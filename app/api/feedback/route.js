// POST /api/feedback { tipo, messaggio, pianta, contatto, trappola }: salva il messaggio nella tabella "feedback".
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabase-server';

export const dynamic = 'force-dynamic';

const TIPI = ['errore', 'suggerimento', 'mancante', 'altro'];

export async function POST(richiesta) {
  let c;
  try {
    c = await richiesta.json();
  } catch (e) {
    return NextResponse.json({ errore: 'richiesta non valida' }, { status: 400 });
  }
  // campo nascosto riempito = programma automatico: si finge che sia andato bene, senza salvare
  if (c.trappola) return NextResponse.json({ ok: true });
  const messaggio = String(c.messaggio || '').trim().slice(0, 2000);
  if (messaggio.length < 5) return NextResponse.json({ errore: 'messaggio troppo corto' }, { status: 400 });
  const riga = {
    tipo: TIPI.includes(c.tipo) ? c.tipo : 'altro',
    messaggio,
    pianta: String(c.pianta || '').trim().slice(0, 120) || null,
    contatto: String(c.contatto || '').trim().slice(0, 120) || null,
  };
  const { error } = await supabaseServer.from('feedback').insert(riga);
  if (error) return NextResponse.json({ errore: 'non salvato' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
