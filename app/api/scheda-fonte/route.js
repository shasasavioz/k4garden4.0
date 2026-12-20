// K4Garden 4.0 - SCHEDA «SECONDO UNA FONTE»: un nome che il Catalogue of Life non accetta ma WCVP (Kew) si' (es. Matthiola tristis Decne. ex Boiss.).
// Si crea (o si aggiorna) una riga in "taxa" con il codice IPNI del nome ("IPNI-295165-1"; se IPNI non lo trova "GBIF-<chiave>") e con i SOLI sinonimi che quella fonte gli attribuisce.
//   https://k4garden40-8dxq.vercel.app/api/scheda-fonte?nome=Matthiola tristis&autore=Decne. ex Boiss.&fonti=WCVP (Kew)
// Risposta come /api/cerca: { trovato, taxa: [ taxon ] }. Errori: mai a vuoto, la scheda chiusa resta com'e'.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { scegliIpni, stessoAutoreIpni, stessiCognomi } from '../../../lib/ancoraIpni';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DATASET = {
  'WCVP (Kew)': 'f382f0ce-323a-4091-bb9f-add557f3a9a2',
};

const VERI = ['SYNONYM', 'HOMOTYPIC_SYNONYM', 'HETEROTYPIC_SYNONYM'];
const MARCATORE = { SUBSPECIES: 'subsp.', VARIETY: 'var.' };

async function json(url, ms = 15000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: c.signal });
    return r.ok ? await r.json() : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(t);
  }
}

const solo = (t) => String(t || '').toLowerCase().replace(/\s+(subsp|ssp|var|f)\.?\s+/g, ' ').replace(/\s+/g, ' ').trim();
const stessoAutore = (a, b) => !a || !b || stessoAutoreIpni(a, b) || stessiCognomi(a, b);

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  const nome = (p.get('nome') || '').trim();
  const autore = (p.get('autore') || '').trim();
  const fonti = (p.get('fonti') || '').split(',').map((x) => x.trim()).filter((x) => DATASET[x]);
  if (nome.length < 3) return NextResponse.json({ trovato: false, taxa: [] });
  // si interrogano SOLO le fonti che accettano quel nome (quelle passate in &fonti=): le altre non hanno niente da dire su questa scheda
  const elenco = fonti;
  if (!elenco.length) return NextResponse.json({ trovato: false, taxa: [], nota: 'nessuna fonte indicata' });

  // 1) il nome accettato dalla fonte (oggi solo WCVP)
  let voce = null;
  let fonte = null;
  const binomio = nome.replace(/\s+(subsp|ssp|var|f)\.?\s+/i, ' ');
  for (const f of elenco) {
    const r = await json('https://api.gbif.org/v1/species?datasetKey=' + DATASET[f] + '&name=' + encodeURIComponent(binomio) + '&limit=40');
    const trovata = ((r && r.results) || []).find((x) => String(x.taxonomicStatus || '').toUpperCase() === 'ACCEPTED' && solo(x.canonicalName) === solo(nome) && stessoAutore(autore, x.authorship));
    if (trovata) {
      voce = trovata;
      fonte = f;
      break;
    }
  }
  if (!voce) return NextResponse.json({ trovato: false, taxa: [], nota: 'nessuna fonte ha questo nome come accettato' });

  // 2) i sinonimi che QUESTA fonte attribuisce al nome, e le sue sottospecie/varieta'
  const rs = await json('https://api.gbif.org/v1/species/' + voce.key + '/synonyms?limit=100');
  const sinonimi = [];
  const visti = new Set();
  for (const x of (rs && rs.results) || []) {
    const completo = x.scientificName || x.canonicalName;
    if (!completo || visti.has(completo)) continue;
    visti.add(completo);
    const stato = x.taxonomicStatus || 'SYNONYM';
    const canonico = x.canonicalName || completo;
    sinonimi.push({
      nome: canonico, nomeCompleto: completo, autore: x.authorship || null, stato, rango: x.rank || null, fonte,
      cercabile: VERI.includes(stato) && canonico.split(' ').length >= 2 && !/\bauct\b|\bnon\b/i.test(completo),
    });
  }
  sinonimi.sort((a, b) => (a.stato === 'HOMOTYPIC_SYNONYM' ? 0 : a.cercabile ? 1 : 2) - (b.stato === 'HOMOTYPIC_SYNONYM' ? 0 : b.cercabile ? 1 : 2));
  const figli = [];
  const rf = await json('https://api.gbif.org/v1/species/' + voce.key + '/children?limit=100');
  for (const x of (rf && rf.results) || []) {
    const m = MARCATORE[x.rank];
    const parole = String(x.canonicalName || '').split(' ');
    if (!m || parole.length !== 3 || (x.taxonomicStatus && x.taxonomicStatus !== 'ACCEPTED')) continue;
    figli.push({ nome: parole[0] + ' ' + parole[1] + ' ' + m + ' ' + parole[2], autore: x.authorship || null, rango: x.rank });
  }

  // 3) il codice: IPNI (non cambia mai), altrimenti quello di GBIF
  let codice = 'GBIF-' + voce.key;
  const ip = await json('https://www.ipni.org/api/1/search?perPage=20&q=' + encodeURIComponent(binomio));
  const sc = ip && scegliIpni(ip.results || [], nome, voce.authorship || autore);
  if (sc && (sc.stato === 'ok' || sc.stato === 'ok_forma') && sc.ipni_id) codice = 'IPNI-' + sc.ipni_id;

  const famiglia = voce.family || null;
  const riga = {
    col_key: codice,
    nome_accettato: nome,
    autore: voce.authorship || autore || null,
    rango: voce.rank || null,
    famiglia,
    stato: 'accettato',
    dati: {
      nome_completo: voce.scientificName || nome, nome_latino: nome, cercato: nome, era_sinonimo: false,
      sinonimi, figli, elevate: [], auct_italia: [], auct_irrisolti: [], areale: null, secondo: fonte,
    },
    aggiornato_il: new Date().toISOString(),
  };
  const { data: salvato, error } = await supabaseServer.from('taxa').upsert(riga, { onConflict: 'col_key' }).select('id').maybeSingle();
  if (error || !salvato) return NextResponse.json({ trovato: false, taxa: [], nota: 'salvataggio non riuscito' });
  const { data: righeCar } = await supabaseServer.from('caratteri').select('taxon_id').eq('esteso', false).eq('taxon_id', salvato.id);

  return NextResponse.json({
    trovato: true,
    taxa: [{
      colKey: codice, nomeLatino: nome, nomeCompleto: riga.dati.nome_completo, nome: voce.canonicalName || nome, autore: riga.autore, rango: riga.rango,
      famiglia, eraSinonimo: false, sinonimi, figli, elevate: [], auctItalia: [], areale: null, auctIrrisolti: [], daCandidati: [],
      secondo: fonte, caratteriPronti: (righeCar || []).length,
    }],
  });
}
