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
  const q = (new URL(richiesta.url).searchParams.get('q') || '').trim();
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
    if (!nome || visti.has(nome.toLowerCase())) continue;
    visti.add(nome.toLowerCase());
    fuori.push({ nome, famiglia: r.family || '', rango: r.rank || '', stato: r.status || r.taxonomicStatus || '' });
    if (fuori.length >= 10) break;
  }
  return NextResponse.json(fuori);
}
