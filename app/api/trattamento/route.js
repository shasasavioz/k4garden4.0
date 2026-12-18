// K4Garden 4.0 - "Trattamento discordante" di una scheda: le quattro fonti accettano lo stesso nome?
// Si guardano il nome della scheda, i nomi che portano a lei e TUTTI i suoi sinonimi, a lotti di 4 nomi (la scheda chiede un lotto dopo l'altro).
//   https://k4garden40-8dxq.vercel.app/api/trattamento?col=5FXVF&da=0       -> primo lotto per la scheda con quel codice
//   https://k4garden40-8dxq.vercel.app/api/trattamento?nome=Matthiola valesiaca&altri=Matthiola fruticulosa subsp. valesiaca (J.Gay ex Gaudin) P.W.Ball
//   aggiungi &altri=Nome Autore|Altro nome Autore per guardare anche altri nomi; &rifai=1 per ignorare le risposte salvate
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { pareriDeiNomi, senzaDoppi, daEtichetta, scomponi, spezza } from '../../../lib/trattamento';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MARCATORI = { SUBSPECIES: 'subsp.', VARIETY: 'var.', FORM: 'f.', SUBVARIETY: 'subvar.', SUBFORM: 'subf.' };
const LOTTO = 4;

export async function GET(req) {
  const p = new URL(req.url).searchParams;
  const sb = supabaseServer;
  const rifai = !!p.get('rifai');
  const fine = Date.now() + 52000;
  const da = Math.max(0, parseInt(p.get('da') || '0', 10) || 0);

  let nome = (p.get('nome') || '').trim();
  let autore = (p.get('autore') || '').trim();
  let sinonimi = [];
  const col = (p.get('col') || '').trim();
  if (col) {
    const { data: t } = await sb.from('taxa').select('nome_accettato, autore, rango, dati').eq('col_key', col).maybeSingle();
    if (!t) return NextResponse.json({ pareri: [], totale: 0, prossimo: null, nota: 'scheda non trovata' });
    // il nome con il rango ("subsp.", "var."), come lo scrive il Catalogue of Life
    nome = String((t.dati && t.dati.nome_latino) || '').trim();
    if (!nome) {
      const parti = String(t.nome_accettato || '').split(' ');
      const m = MARCATORI[String(t.rango || '').toUpperCase()];
      nome = m && parti.length === 3 && !/\.$/.test(parti[2]) && parti[1] !== '×' ? `${parti[0]} ${parti[1]} ${m} ${parti[2]}` : t.nome_accettato || '';
    }
    autore = String(t.autore || '').trim();
    // tutti i sinonimi della scheda (quelli veri: niente auct. e simili)
    for (const x of (t.dati && t.dati.sinonimi) || []) {
      if (x.cercabile === false) continue;
      const s = x.nomeCompleto ? spezza(x.nomeCompleto) : null;
      if (s && s.nome.split(' ').length >= 2) sinonimi.push(s);
      else if (x.nome) sinonimi.push({ nome: x.nome, aut: x.autore || '' });
    }
  }
  if (!nome) return NextResponse.json({ aiuto: 'Scrivi ?col=5FXVF oppure ?nome=Matthiola valesiaca' });

  // i nomi che portano a questa scheda (hanno gia' il loro autore), poi tutti i sinonimi
  const altri = String(p.get('altri') || '').split('|').map(daEtichetta).filter(Boolean);
  const elenco = senzaDoppi([{ nome, aut: autore, ruolo: 'nome' }, ...altri.map((x) => ({ ...x, ruolo: 'nome' })), ...sinonimi.map((x) => ({ ...x, ruolo: 'sinonimo' }))]);
  const lotto = elenco.slice(da, da + LOTTO);

  try {
    const pareri = await pareriDeiNomi(sb, lotto, { rifai, fine });
    const dopo = da + LOTTO < elenco.length ? da + LOTTO : null;
    return NextResponse.json({ nome, autore, totale: elenco.length, da, prossimo: dopo, guardati: lotto.map((x) => `${x.nome} ${x.aut}`.trim()), pareri, ...scomponi(pareri) });
  } catch (e) {
    return NextResponse.json({ pareri: [], totale: elenco.length, da, prossimo: null }); // in silenzio: la scheda resta com'e'
  }
}
