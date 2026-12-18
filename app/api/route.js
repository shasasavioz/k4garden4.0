// K4Garden 4.0 - "Trattamento discordante" di una scheda: le quattro fonti accettano lo stesso nome?
//   https://k4garden40-8dxq.vercel.app/api/trattamento?col=5FXVF                       -> per la scheda con quel codice
//   https://k4garden40-8dxq.vercel.app/api/trattamento?nome=Matthiola valesiaca&autore=(J.Gay ex Gaudin) Boiss.
//   aggiungi &altri=Nome Autore|Altro nome Autore per guardare anche altri nomi (come fa la scheda con i nomi che portano a lei)
//   aggiungi &rifai=1 per ignorare le risposte salvate
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { trattamento, daEtichetta, chiave } from '../../../lib/trattamento';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MARCATORI = { SUBSPECIES: 'subsp.', VARIETY: 'var.', FORM: 'f.', SUBVARIETY: 'subvar.', SUBFORM: 'subf.' };

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  const sb = supabaseServer;
  const rifai = !!p.get('rifai');
  const fine = Date.now() + 52000;

  let nome = (p.get('nome') || '').trim();
  let autore = (p.get('autore') || '').trim();
  const col = (p.get('col') || '').trim();
  if (col) {
    const { data: t } = await sb.from('taxa').select('nome_accettato, autore, rango, dati').eq('col_key', col).maybeSingle();
    if (!t) return NextResponse.json({ discordante: false, gruppi: [], nota: 'scheda non trovata' });
    // il nome con il rango ("subsp.", "var."), come lo scrive il Catalogue of Life
    nome = String((t.dati && t.dati.nome_latino) || '').trim();
    if (!nome) {
      const parti = String(t.nome_accettato || '').split(' ');
      const m = MARCATORI[String(t.rango || '').toUpperCase()];
      nome = m && parti.length === 3 && !/\.$/.test(parti[2]) && parti[1] !== '×' ? `${parti[0]} ${parti[1]} ${m} ${parti[2]}` : t.nome_accettato || '';
    }
    autore = String(t.autore || '').trim();
  }
  if (!nome) return NextResponse.json({ aiuto: 'Scrivi ?col=5FXVF oppure ?nome=Matthiola valesiaca&autore=(J.Gay ex Gaudin) Boiss.' });

  // altri nomi che portano a questa scheda (massimo 2): hanno gia' il loro autore
  const altri = String(p.get('altri') || '')
    .split('|')
    .map(daEtichetta)
    .filter((x) => x && chiave(x.nome) !== chiave(nome))
    .slice(0, 2);

  try {
    const r = await trattamento(sb, [{ nome, aut: autore }, ...altri], { rifai, fine });
    return NextResponse.json({ nome, autore, altri: altri.map((x) => `${x.nome} ${x.aut}`.trim()), ...r });
  } catch (e) {
    return NextResponse.json({ discordante: false, gruppi: [] }); // in silenzio: la scheda resta com'e'
  }
}
