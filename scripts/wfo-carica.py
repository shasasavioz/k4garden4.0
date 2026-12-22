#!/usr/bin/env python3
# K4Garden 4.0 - carica la WFO Plant List in Supabase Storage (bucket "wfo"), un file per genere.
# Uso: python3 scripts/wfo-carica.py FILE.zip [--prova CARTELLA]
#   con --prova non carica niente: scrive i file in CARTELLA (per controllare).
# Chiavi: NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY dai Secrets di GitHub (mai scritte nel codice).
# Ogni file «<genere>.json.gz» contiene: "n" = i nomi di quel genere (id, nome, autore, rango, stato A/S/U, stato nomenclaturale,
# codice IPNI, id e nome del nome accettato), "f" = la famiglia del genere e "s" = per ogni nome accettato di quel genere, i suoi sinonimi secondo WFO.
import csv, gzip, io, json, os, re, sys, time, unicodedata, zipfile, collections, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

csv.field_size_limit(10**9)
RANGHI = {'species', 'subspecies', 'variety', 'form', 'subvariety', 'subform', 'prole', 'unranked'}
STATO = {'Accepted': 'A', 'Synonym': 'S', 'Unchecked': 'U'}


def slug(genere):
    s = unicodedata.normalize('NFKD', genere).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '_', s).strip('_') or 'senza_genere'


def leggi(percorso_zip):
    righe = {}
    with zipfile.ZipFile(percorso_zip) as z:
        with z.open('classification.csv') as f:
            testo = io.TextIOWrapper(f, encoding='utf-8', errors='replace', newline='')
            for r in csv.DictReader(testo, delimiter='\t', quotechar='"'):
                if r['taxonRank'] not in RANGHI:
                    continue
                nome = r['scientificName']
                genere = r['genus'] or nome.split(' ')[0]
                ipni = r['scientificNameID'].rsplit(':', 1)[-1] if r['scientificNameID'] else ''
                righe[r['taxonID']] = (nome, r['scientificNameAuthorship'], r['taxonRank'][:4], STATO.get(r['taxonomicStatus'], 'U'),
                                       r['nomenclaturalStatus'][:3], ipni, r['acceptedNameUsageID'], genere, r['family'])
    return righe


def costruisci(righe):
    gruppi = collections.defaultdict(lambda: {'n': [], 's': collections.defaultdict(list), 'f': collections.Counter()})
    for tid, (nome, aut, rango, stato, nomst, ipni, acc_id, genere, famiglia) in righe.items():
        acc = righe.get(acc_id) if acc_id else None
        acc_nome = (acc[0] + ' ' + acc[1]).strip() if acc else ''
        if famiglia:
            gruppi[slug(genere)]['f'][famiglia] += 1
        gruppi[slug(genere)]['n'].append([tid, nome, aut, rango, stato, nomst, ipni, acc_id if acc else '', acc_nome])
        if acc:
            gruppi[slug(acc[7])]['s'][acc_id].append([nome, aut, nomst, ipni, stato])
    return gruppi


def carica(url, chiave, cartella_bucket, nome_file, dati, tentativi=4):
    indirizzo = '%s/storage/v1/object/%s/%s' % (url, cartella_bucket, nome_file)
    for t in range(tentativi):
        try:
            rich = urllib.request.Request(indirizzo, data=dati, method='POST', headers={
                'Authorization': 'Bearer ' + chiave, 'apikey': chiave, 'x-upsert': 'true', 'Content-Type': 'application/gzip'})
            with urllib.request.urlopen(rich, timeout=60) as r:
                r.read()
            return None
        except urllib.error.HTTPError as e:
            errore = 'HTTP %s %s' % (e.code, e.read()[:200])
        except Exception as e:
            errore = str(e)
        time.sleep(2 * (t + 1))
    return errore


def main():
    if len(sys.argv) < 2:
        sys.exit('Manca il file zip')
    prova = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == '--prova' else None
    inizio = time.time()
    righe = leggi(sys.argv[1])
    gruppi = costruisci(righe)
    print('Nomi letti:', len(righe), '- file da fare:', len(gruppi), '- %.0f s' % (time.time() - inizio), flush=True)

    def pronto(k):
        v = gruppi[k]
        d = json.dumps({'f': (v['f'].most_common(1) or [('', 0)])[0][0], 'n': v['n'], 's': v['s']}, ensure_ascii=False, separators=(',', ':')).encode()
        return gzip.compress(d, 6)

    if prova:
        os.makedirs(prova, exist_ok=True)
        tot = 0
        for k in gruppi:
            z = pronto(k)
            tot += len(z)
            open(os.path.join(prova, k + '.json.gz'), 'wb').write(z)
        print('PROVA: scritti %d file, %.1f MB' % (len(gruppi), tot / 1e6))
        return

    url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '').rstrip('/')
    chiave = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
    if not url or not chiave:
        sys.exit('Mancano i Secrets NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY')
    fatti = 0
    falliti = []

    def lavoro(k):
        return k, carica(url, chiave, 'wfo', k + '.json.gz', pronto(k))

    with ThreadPoolExecutor(max_workers=12) as pool:
        for k, err in pool.map(lavoro, list(gruppi)):
            fatti += 1
            if err:
                falliti.append((k, err))
            if fatti % 2000 == 0:
                print('caricati %d/%d (falliti %d) - %.0f s' % (fatti, len(gruppi), len(falliti), time.time() - inizio), flush=True)
    for k, err in falliti[:20]:
        print('FALLITO', k, err)
    if falliti:
        sys.exit('Falliti %d file: rilancia l\'azione (quelli già caricati si sovrascrivono senza danni)' % len(falliti))
    # per ultimo, il file che dice quale versione è caricata
    meta = json.dumps({'versione': os.environ.get('WFO_VERSIONE', ''), 'nomi': len(righe), 'file': len(gruppi), 'caricato_il': time.strftime('%Y-%m-%d')}).encode()
    carica(url, chiave, 'wfo', '_versione.json', meta)
    print('Fatto: %d file in %.0f s' % (len(gruppi), time.time() - inizio))


main()
