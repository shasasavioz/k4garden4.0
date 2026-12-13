// /api/suggerisci?q=potentilla pus   -> barra a tendina: nomi (senza autore) con subsp., var., f.
// Usa l'elenco di suggerimenti di GBIF sulla checklist COL XR; se non risponde nulla, riprova senza limitare la checklist.
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const COL_XR = '7ddf754f-d193-4cc9-b351-99906754a03b';
const MARCATORE = { SUBSPECIES: 'subsp.', VARIETY: 'var.', FORM: 'f.' };

// nome senza autore, con l'indicazione del rango: "Salvia rosmarinus subsp. rosmarinus"
function nomePulito(r) {
  const canonico = String(r.canonicalName || '').trim();
  if (!canonico) return null;
  const parole = canonico.split(' ');
  const marcatore = MARCATORE[r.rank];
  if (marcatore && parole.length === 3) return parole[0] + ' ' + parole[1] + ' ' + marcatore + ' ' + parole[2];
  return canonico;
}

// species/suggest di GBIF di solito NON ha il campo "authorship": l'autore si ricava da scientificName togliendo il nome canonico
function autoreDi(r) {
  if (r.authorship) return String(r.authorship).trim();
  const canonico = String(r.canonicalName || '').trim();
  const completo = String(r.scientificName || '').trim();
  if (!canonico || !completo) return '';
  if (completo.startsWith(canonico)) return completo.slice(canonico.length).trim();
  // "Salvia rosmarinus subsp. rosmarinus L." o ordine diverso: si tolgono le parole del nome e i marcatori di rango
  const nome = new Set(canonico.toLowerCase().split(' '));
  const marcatori = new Set(['subsp.', 'ssp.', 'var.', 'f.', 'forma', 'subspecies']);
  const parole = completo.split(' ');
  let i = 0;
  while (i < parole.length && (nome.has(parole[i].toLowerCase()) || marcatori.has(parole[i].toLowerCase()))) i++;
  return parole.slice(i).join(' ').trim();
}

async function chiedi(q, conChecklist) {
  const indirizzo =
    'https://api.gbif.org/v1/species/suggest?q=' + encodeURIComponent(q) +
    (conChecklist ? '&datasetKey=' + COL_XR : '') +
    '&rank=SPECIES&rank=SUBSPECIES&rank=VARIETY&rank=FORM&limit=40';
  const r = await fetch(indirizzo, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error('GBIF ' + r.status);
  return await r.json();
}

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const q = (parametri.get('q') || '').trim();
  const conAutori = parametri.get('autori') === '1'; // per Compara: due omonimi con autori diversi restano distinti
  if (q.length < 3 || q.length > 80) return NextResponse.json([]);

  let righe = [];
  try {
    righe = await chiedi(q, true);
    if (!righe.length) righe = await chiedi(q, false);
  } catch (e) {
    return NextResponse.json([]);
  }

  const visti = new Set();
  const fuori = [];
  for (const r of righe) {
    const nome = nomePulito(r);
    const autore = conAutori ? autoreDi(r) : '';
    const chiave = (nome || '').toLowerCase() + '|' + autore.toLowerCase();
    if (!nome || visti.has(chiave)) continue;
    visti.add(chiave);
    fuori.push({ nome, ...(conAutori ? { autore } : {}), famiglia: r.family || '', rango: r.rank || '', stato: r.status || r.taxonomicStatus || '' });
    if (fuori.length >= 10) break;
  }
  return NextResponse.json(fuori);
}
