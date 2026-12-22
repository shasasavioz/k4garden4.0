// K4Garden 4.0 - "Trattamento discordante": le quattro fonti (Catalogue of Life, GBIF Backbone, WFO, WCVP/Kew) dicono lo stesso nome accettato?
// NON decide niente: raggruppa i nomi accettati e dice chi li accetta. Una fonte che non risponde o non conosce il nome non compare (in silenzio);
// se non risponde, si usa l'ultima risposta salvata nella tabella pareri_fonti (se c'e').
import { conMemoria } from './pareriFonti';
import { stessoAutoreIpni, stessiCognomi } from './ancoraIpni';

const COL_XR = '7ddf754f-d193-4cc9-b351-99906754a03b';
const WCVP = 'f382f0ce-323a-4091-bb9f-add557f3a9a2';

// ordine in cui le fonti si scrivono
export const FONTI = [
  { sigla: 'COL', nome: 'Catalogue of Life' },
  // GBIF Backbone tolto il 20 dicembre 2026: e' fermo al 2023 e GBIF oggi usa il Catalogue of Life Extended Release
  { sigla: 'WFO', nome: 'WFO' },
  { sigla: 'WCVP', nome: 'WCVP (Kew)' },
];

const RANGO = /^(subsp|ssp|var|f|forma|subvar|subf|subforma|nothosubsp|convar)\.?$/i;
const compat = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9×]/g, '');
const norm = (x) => String(x || '').toLowerCase().replace(/\b(ssp|subsp)\.?\s+/g, 'subsp. ').replace(/\s+/g, ' ').trim();
const maiuscola = (n) => String(n || '').trim().replace(/^./, (c) => c.toUpperCase());

// "Matthiola fruticulosa subsp. valesiaca (J.Gay ex Gaudin) P.W.Ball" -> { nome: "Matthiola fruticulosa subsp. valesiaca", aut: "(J.Gay ex Gaudin) P.W.Ball" }
export function spezza(testo) {
  const p = String(testo || '').trim().split(/\s+/).filter(Boolean);
  let k = Math.min(2, p.length);
  if (/^[×x]$/i.test(p[1] || '') && p[2]) k = 3;
  if (RANGO.test(p[k] || '') && p[k + 1]) k += 2;
  const nome = p.slice(0, k).map((x, i) => (i === k - 2 && RANGO.test(x) ? x.replace(/^ssp\.?$/i, 'subsp.').replace(/^forma\.?$/i, 'f.').replace(/^([a-z]+)$/i, '$1.') : x)).join(' ');
  return { nome, aut: p.slice(k).join(' ') };
}

// Chiave per confrontare i nomi: minuscole, "ssp." = "subsp.", e la sottospecie nominale ("x y subsp. y") e' la specie stessa ("x y")
export function chiave(nome) {
  const p = norm(spezza(nome).nome).split(' ');
  return p.length === 4 && RANGO.test(p[2]) && p[1] === p[3] ? p[0] + ' ' + p[1] : p.join(' ');
}

const autoriUguali = (a, b) => {
  if (!a || !b) return true; // se uno dei due manca l'autore non si puo' distinguere: vale il nome
  return compat(a) === compat(b) || stessoAutoreIpni(a, b) || (stessiCognomi(a, b) && stessiCognomi(b, a));
};

// ---------------------------------------------------------------- lettura delle fonti (ognuna ritorna { esito: 'ok'|'nessuno'|'errore', frase: JSON delle voci })
const intest = { 'User-Agent': 'Mozilla/5.0 (compatible; K4Garden/1.0)', Accept: 'text/html' };
async function scarica(url, ms, extra) {
  const r = await fetch(url, { headers: { ...intest, ...(extra || {}) }, signal: AbortSignal.timeout(ms), cache: 'no-store' });
  return { status: r.status, testo: await r.text() };
}
const voceDa = (nomeTesto, statoTesto, accettatoTesto, url) => {
  const a = spezza(nomeTesto);
  const acc = accettatoTesto ? spezza(accettatoTesto) : null;
  return { nome: a.nome, aut: a.aut, stato: statoTesto, accNome: acc ? acc.nome : null, accAut: acc ? acc.aut : '', url: url || null };
};

// WFO: dal 22 dicembre 2026 non si interroga piu' il portale (risponde 403 a Vercel): si leggono i file della WFO Plant List (dicembre 2026, CC0)
// caricati in Supabase Storage (bucket pubblico "wfo", un file per genere: "<genere>.json.gz", fatti da scripts/wfo-carica.py).
// Dentro: "n" = nomi del genere [id, nome, autore, rango, stato A/S/U, stato nomenclaturale, codice IPNI, id accettato, nome accettato con autore].
const slugGenere = (g) => String(g || '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'senza_genere';
const FILE_WFO = new Map(); // file gia' letti in questa esecuzione (i nomi dello stesso genere non si riscaricano)

async function fileWfo(genere, ms) {
  const slug = slugGenere(genere);
  if (FILE_WFO.has(slug)) return FILE_WFO.get(slug);
  const base = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  const r = await fetch(`${base}/storage/v1/object/public/wfo/${slug}.json.gz`, { signal: AbortSignal.timeout(ms), cache: 'no-store' });
  if (r.status === 404 || r.status === 400) return null; // genere che WFO non ha
  if (r.status !== 200) throw new Error('WFO ' + r.status);
  const testo = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
  const dati = JSON.parse(testo);
  if (FILE_WFO.size > 12) FILE_WFO.delete(FILE_WFO.keys().next().value);
  FILE_WFO.set(slug, dati);
  return dati;
}

async function leggiWfo(nome, fine) {
  const ms = () => Math.min(15000, Math.max(3000, fine - Date.now()));
  const cap = maiuscola(nome);
  let dati;
  try {
    dati = await fileWfo(cap.split(' ')[0], ms());
  } catch (e) {
    return { esito: 'errore' };
  }
  if (!dati) return { esito: 'nessuno', nome: cap, frase: '[]' };
  const voci = (dati.n || [])
    .filter((x) => chiave(x[1]) === chiave(nome))
    .map((x) => {
      const stato = x[4] === 'A' ? 'accepted' : x[4] === 'S' ? 'synonym' : 'altro'; // «Unchecked»: WFO non l'ha valutato, nessun parere
      return voceDa(`${x[1]} ${x[2] || ''}`, stato, x[4] === 'S' && x[8] ? x[8] : null, `https://www.worldfloraonline.org/taxon/${x[0]}`);
    });
  return { esito: voci.length ? 'ok' : 'nessuno', nome: cap, frase: JSON.stringify(voci.slice(0, 10)) };
}

async function leggiGbif(dataset, nome, fine) {
  const ms = () => Math.min(15000, Math.max(3000, fine - Date.now()));
  const cap = maiuscola(nome);
  const due = norm(cap).split(' ').slice(0, 2).join(' ');
  const rotte = [
    `https://api.gbif.org/v1/species?datasetKey=${dataset}&name=${encodeURIComponent(cap)}&limit=40`,
    `https://api.gbif.org/v1/species/search?datasetKey=${dataset}&q=${encodeURIComponent(due)}&limit=100`,
  ];
  const ris = await Promise.all(
    rotte.map(async (u) => {
      try {
        const r = await scarica(u, ms(), { Accept: 'application/json' });
        return r.status === 200 ? JSON.parse(r.testo).results || [] : null;
      } catch (e) {
        return null;
      }
    })
  );
  if (ris.every((x) => x === null)) return { esito: 'errore' };
  const tutte = new Map();
  for (const lista of ris) for (const x of lista || []) tutte.set(x.key, x);
  const voci = [];
  for (const x of tutte.values()) {
    const st = String(x.taxonomicStatus || '').toUpperCase();
    const stato = st === 'ACCEPTED' ? 'accepted' : ['SYNONYM', 'HOMOTYPIC_SYNONYM', 'HETEROTYPIC_SYNONYM'].includes(st) ? 'synonym' : 'altro'; // dubbi, usati male, parziali: nessun parere
    const v = voceDa(x.scientificName || x.canonicalName, stato, x.accepted || null, `https://www.gbif.org/species/${x.key}`);
    if (x.authorship) v.aut = x.authorship;
    if (x.family) v.fam = x.family;
    if (chiave(v.nome) === chiave(nome)) voci.push(v);
  }
  return { esito: voci.length ? 'ok' : 'nessuno', nome: cap, frase: JSON.stringify(voci.slice(0, 10)) };
}

const LETTORI = {
  COL: (n, f) => leggiGbif(COL_XR, n, f),
  WFO: (n, f) => leggiWfo(n, f),
  WCVP: (n, f) => leggiGbif(WCVP, n, f),
};

// ---------------------------------------------------------------- dalle voci ai gruppi (funzione pura: si prova senza rete)
const eAutonimo = (n) => {
  const p = norm(spezza(n).nome).split(' ');
  return p.length === 4 && RANGO.test(p[2]) && p[1] === p[3];
};

// voci: { COL: [...], GBIF: [...], WFO: [...], WCVP: [...] } per UN nome; aut = autore del nome (omonimi con altro autore si ignorano)
export function pareriPerNome(voci, nome, aut) {
  const out = [];
  for (const f of FONTI) {
    let lista = (voci[f.sigla] || []).filter((v) => chiave(v.nome) === chiave(nome));
    // una sottospecie nominale senza autore («Potentilla glandulosa subsp. glandulosa») non e' il nome «Potentilla glandulosa Th.Wolf»: senza autore non si puo' dire che sia lui
    if (aut) lista = lista.filter((v) => !(!v.aut && eAutonimo(v.nome) && !eAutonimo(nome)) && autoriUguali(aut, v.aut));
    else {
      // senza autore: vale solo se la fonte ha UN solo autore per quel nome
      const diversi = lista.filter((v, i) => lista.findIndex((w) => autoriUguali(w.aut, v.aut)) === i);
      if (diversi.length > 1) lista = [];
    }
    for (const v of lista.slice(0, 1)) {
      if (v.stato === 'accepted') out.push({ fonte: f.sigla, nome: v.nome, aut: v.aut || aut || '', url: v.url, fam: v.fam || '' });
      else if (v.stato === 'synonym' && v.accNome) out.push({ fonte: f.sigla, nome: v.accNome, aut: v.accAut || '', url: v.url, fam: v.fam || '' });
    }
  }
  return out;
}

// pareri (di tutti i nomi guardati) -> gruppi di nomi accettati, ognuno con l'elenco di chi lo accetta
export function raggruppa(pareri) {
  const gruppi = [];
  for (const p of pareri) {
    const k = chiave(p.nome);
    let g = gruppi.find((q) => q.k === k && autoriUguali(q.aut, p.aut));
    if (!g) gruppi.push((g = { k, nome: p.nome, aut: p.aut || '', fonti: [], vie: [], fam: '' }));
    if (!g.aut && p.aut) g.aut = p.aut;
    if (!g.fam && p.fam) g.fam = p.fam;
    if (p.ruolo === 'sinonimo' && p.per && !g.vie.includes(p.per)) g.vie.push(p.per);
    if (!g.fonti.includes(p.fonte)) g.fonti.push(p.fonte);
  }
  for (const g of gruppi) g.fonti = FONTI.filter((f) => g.fonti.includes(f.sigla)).map((f) => f.nome);
  gruppi.sort((a, b) => a.k.localeCompare(b.k)); // ordine alfabetico
  return gruppi;
}

// Pareri delle quattro fonti su un gruppo di nomi [{ nome, aut }] (nomi in parallelo, fonti in parallelo). Ritorna la lista dei pareri.
export async function pareriDeiNomi(sb, nomi, { rifai = false, fine = Date.now() + 50000 } = {}) {
  const per = await Promise.all(
    nomi.map(async (n) => {
      const k = 'n2:' + chiave(n.nome);
      const risposte = await Promise.all(
        FONTI.map(async (f) => {
          try {
            const r = await conMemoria(sb, 'T-' + f.sigla, k, () => LETTORI[f.sigla](n.nome, fine), { rifai });
            return [f.sigla, r && r.esito === 'ok' && r.frase ? JSON.parse(r.frase) : []];
          } catch (e) {
            return [f.sigla, []]; // la fonte non risponde e non c'e' niente di salvato: nessuna menzione
          }
        })
      );
      const per = `${n.nome} ${n.aut || ''}`.trim();
      return pareriPerNome(Object.fromEntries(risposte), n.nome, n.aut).map((p) => ({ ...p, per, ruolo: n.ruolo || 'nome', proprio: chiave(p.nome) === chiave(n.nome) }));
    })
  );
  return per.flat();
}

// Dai pareri di tutti i nomi guardati ai due blocchi della scheda:
//  - gruppi: i nomi del riquadro «Trattamento discordante»: SOLO quelli con un nesso con la specie cercata, cioe' i pareri sul nome della scheda e sui nomi che portano a lei
//  - altri: tutto cio' che nasce da un SINONIMO (sia che una fonte lo accetti come nome proprio, sia che lo porti altrove) e non e' gia' nel riquadro
//    («alcuni sinonimi di questa scheda per ... portano a:»), con i sinonimi interessati (vie)
export function scomponi(pareri) {
  const principali = pareri.filter((p) => p.ruolo !== 'sinonimo');
  const gruppi = raggruppa(principali);
  const altrove = pareri.filter((p) => p.ruolo === 'sinonimo' && !gruppi.some((g) => g.k === chiave(p.nome) && autoriUguali(g.aut, p.aut)));
  return { gruppi, altri: raggruppa(altrove) };
}

// elenco dei nomi senza doppioni (stesso nome e stesso autore)
export function senzaDoppi(nomi) {
  const unici = [];
  for (const n of nomi) if (n && n.nome && !unici.some((u) => chiave(u.nome) === chiave(n.nome) && autoriUguali(u.aut, n.aut))) unici.push(n);
  return unici;
}

// "Rheum altaicum Losinsk. (synonym)" -> { nome: "Rheum altaicum", aut: "Losinsk." } ; null per i nomi che non sono un parere (auct., usati male, ambigui)
export function daEtichetta(e) {
  const t = String(e || '').trim();
  if (!t || /\bauct\b|\bnon\b|misapplied|ambiguous|proparte|pro parte/i.test(t)) return null;
  // l'etichetta puo' finire con «(sinonimo secondo WCVP (Kew))» o «(sinonimo secondo POWO / WCVP)»: parentesi dentro parentesi e barre, si taglia tutto
  const pulito = t.replace(/\s*\(sinonimo secondo[\s\S]*$/i, '').replace(/\s*\((?:[a-zà-ú_ ]+)\)\s*$/i, '').trim();
  const s = spezza(pulito);
  return s.nome.split(' ').length >= 2 ? s : null;
}
