// /api/cerca?q=Potentilla pusilla
// Chiede a COL XR il taxon accettato e lo salva nella tabella "taxa".
// Per vedere la risposta cruda di GBIF (utile per controllare i campi): /api/cerca?q=...&grezzo=1
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { chiediGBIFGrezzo, taxonAccettato } from '../../../lib/colxr';

export const dynamic = 'force-dynamic';

export async function GET(richiesta) {
  const parametri = new URL(richiesta.url).searchParams;
  const q = (parametri.get('q') || '').trim();
  if (q.length < 3) {
    return NextResponse.json({ errore: 'Scrivi un nome, per esempio ?q=Potentilla pusilla' }, { status: 400 });
  }

  let dati;
  try {
    dati = await chiediGBIFGrezzo(q);
  } catch (e) {
    return NextResponse.json({ errore: 'GBIF non risponde: ' + e.message }, { status: 502 });
  }

  if (parametri.get('grezzo') === '1') {
    return NextResponse.json(dati);
  }

  const t = taxonAccettato(dati);
  if (!t || !t.colKey) {
    return NextResponse.json({ cercato: q, trovato: false, nota: 'COL XR non ha una corrispondenza esatta.' });
  }

  const riga = {
    col_key: t.colKey,
    nome_accettato: t.nome,
    autore: t.autore,
    rango: t.rango,
    famiglia: t.famiglia,
    stato: 'accettato',
    dati: { nome_completo: t.nomeCompleto, cercato: q, era_sinonimo: t.eraSinonimo },
    aggiornato_il: new Date().toISOString(),
  };

   const { data: esistente } = await supabaseServer
    .from('taxa')
    .select('id')
    .eq('col_key', t.colKey)
    .maybeSingle();

  let error;
  if (esistente) {
    ({ error } = await supabaseServer.from('taxa').update(riga).eq('id', esistente.id));
  } else {
    ({ error } = await supabaseServer.from('taxa').insert(riga));
  }
  if (error) {
    return NextResponse.json({ errore: 'Salvataggio fallito: ' + error.message, taxon: t }, { status: 500 });
  }

  return NextResponse.json({ cercato: q, trovato: true, salvato: true, taxon: t });
}
