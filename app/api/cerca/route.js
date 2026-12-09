// /api/cerca?q=Potentilla pusilla
// Chiede a COL XR il taxon accettato e lo salva nella tabella "taxa".
// Per vedere la risposta cruda di GBIF (utile per controllare i campi): /api/cerca?q=...&grezzo=1
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';
import { chiediGBIFGrezzo, taxonAccettato, candidatiPerNome } from '../../../lib/colxr';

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

  // elenco di tutti i taxa con questo nome (omonimi, autori diversi): se fallisce, la ricerca prosegue lo stesso
  let candidati = [];
  let erroreCandidati = null;
  try {
    candidati = await candidatiPerNome(q);
  } catch (e) {
    erroreCandidati = e.message;
  }

  if (parametri.get('candidati') === '1') {
    return NextResponse.json({ cercato: q, candidati, erroreCandidati });
  }

  const t = taxonAccettato(dati);
  if (!t || !t.colKey) {
    return NextResponse.json({ cercato: q, trovato: false, candidati, nota: 'COL XR non ha una corrispondenza esatta.' });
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

  const { error } = await supabaseServer.from('taxa').upsert(riga, { onConflict: 'col_key' });
  if (error) {
    return NextResponse.json({ errore: 'Salvataggio fallito: ' + error.message, taxon: t }, { status: 500 });
  }

  return NextResponse.json({ cercato: q, trovato: true, salvato: true, taxon: t, candidati, erroreCandidati });
}
