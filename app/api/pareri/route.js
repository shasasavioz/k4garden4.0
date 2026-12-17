// K4Garden 4.0 - PROVA: pareri di WFO e POWO su un nome, cercati per codice IPNI. Non cambia niente di visibile nell'app.
//   https://k4garden40-8dxq.vercel.app/api/pareri?ipni=295165-1&nome=Betula oycoviensis
//   https://k4garden40-8dxq.vercel.app/api/pareri?col=5FXVF          -> i nomi (con codice IPNI) dei testi di quella scheda
//   aggiungi &rifai=1 per ignorare la memoria
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { parereWfo, parereWcvp, elencoPareri, conMemoria } from '../../../lib/pareriFonti';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  const sb = supabaseServer;
  const rifai = !!p.get('rifai');
  const fine = Date.now() + 52000;

  const uno = async (ipni, nome, autore) => {
    const [wfo, wcvp] = await Promise.all([
      conMemoria(sb, 'WFO', ipni, () => parereWfo(nome, ipni, fine), { rifai }),
      conMemoria(sb, 'WCVP', ipni, () => parereWcvp(ipni, nome, autore, fine), { rifai }),
    ]);
    return { ipni, nome, ipni_link: `https://www.ipni.org/n/${ipni}`, WFO: wfo, WCVP: wcvp };
  };

  // PROVA su un elenco di nomi senza autore: ?lista=1&da=0 (poi da=6, da=12). Mostra WFO e WCVP, tutti i nomi con quel binomio.
  if (p.get('lista')) {
    const NOMI = [
      'Codonopsis dicentrifolia', 'Acanthus balcanicus', 'Dianthus lumnitzeri', 'Spiraea latifolia', 'Ledum palustre subsp. groenlandicum', 'Aster ibericus',
      'Campanula ochroleuca', 'Symphyandra armena', 'Campanula latifolia var. macrantha', 'Centaurea fischeri', 'Echium russicum', 'Aster sibiricus',
      'Anemone halleri', 'Rheum altaicum', 'Minuartia laricifolia subsp. kitaibelii', 'Stemmacantha rhapontica subsp. lamarckii', 'Potentilla ambigua', 'Minuartia laricifolia subsp. laricifolia', 'Minuartia laricifolia',
    ];
    const da = Math.max(0, parseInt(p.get('da') || '0', 10) || 0);
    const gruppo = (p.get('nomi') ? p.get('nomi').split(';').map((x) => x.trim()).filter(Boolean) : NOMI).slice(da, da + 6);
    const ris = await Promise.all(gruppo.map((n) => elencoPareri(n, fine, !!p.get('dettagli'))));
    return NextResponse.json({ da, mostrati: gruppo.length, prossimo: da + 6 < NOMI.length && !p.get('nomi') ? `https://k4garden40-8dxq.vercel.app/api/pareri?lista=1&da=${da + 6}` : null, risultati: ris });
  }

  // DIAGNOSI WCVP via GBIF: elenca i dataset che si chiamano "World Checklist of Vascular Plants" e prova un nome.
  if (p.get('gbifwcvp')) {
    const nome = (p.get('nome') || 'Betula pendula').trim();
    const get = async (u) => {
      try {
        const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000), cache: 'no-store' });
        return { http: r.status, json: await r.json().catch(() => null) };
      } catch (e) {
        return { http: 0, errore: String(e && e.message ? e.message : e) };
      }
    };
    const ds = await get('https://api.gbif.org/v1/dataset?q=World%20Checklist%20of%20Vascular%20Plants&limit=10');
    const dataset = ds.json && Array.isArray(ds.json.results) ? ds.json.results.map((d) => ({ key: d.key, titolo: d.title, tipo: d.type })) : ds.errore || ds.http;
    const chiave = p.get('chiave') || 'f382f0ce-323a-4091-bb9f-add557f3a9a2';
    const sp = await get(`https://api.gbif.org/v1/species?datasetKey=${chiave}&name=${encodeURIComponent(nome)}&limit=5`);
    const prove = sp.json && Array.isArray(sp.json.results)
      ? sp.json.results.map((x) => ({ key: x.key, taxonID: x.taxonID, nome: x.scientificName, stato: x.taxonomicStatus, accettato: x.accepted }))
      : sp.errore || sp.http;
    return NextResponse.json({ dataset_trovati: dataset, chiave_provata: chiave, http_ricerca: sp.http, voci: prove });
  }

  const col = p.get('col');
  if (col) {
    const { data: t } = await sb.from('taxa').select('id, nome_accettato').eq('col_key', col).maybeSingle();
    if (!t) return NextResponse.json({ errore: 'scheda non trovata' });
    const { data: righe } = await sb.from('fonti_testi').select('ipni_id, nome_origine, autore_origine').eq('taxon_id', t.id).not('ipni_id', 'is', null);
    const visti = new Map();
    const autori = new Map();
    for (const r of righe || []) {
      const cod = String(r.ipni_id).split(',')[0].trim();
      if (cod && !visti.has(cod)) {
        visti.set(cod, r.nome_origine);
        autori.set(cod, r.autore_origine);
      }
    }
    const elenco = [...visti].slice(0, 3);
    const out = [];
    for (const [cod, nome] of elenco) out.push(await uno(cod, nome, autori.get(cod)));
    return NextResponse.json({ scheda: t.nome_accettato, nomi_mostrati: elenco.length, nomi_totali: visti.size, risultati: out });
  }

  const ipni = (p.get('ipni') || '').trim();
  const nome = (p.get('nome') || '').trim();
  if (!/^\d+-\d+$/.test(ipni) || !nome) return NextResponse.json({ aiuto: 'Scrivi ?ipni=295165-1&nome=Betula oycoviensis oppure ?col=5FXVF' });
  return NextResponse.json(await uno(ipni, nome, (p.get('autore') || '').trim()));
}
