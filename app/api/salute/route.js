// Pagina di controllo: /api/salute
// Dice se le variabili ci sono (solo i NOMI, mai i valori) e se il database risponde.
import { NextResponse } from 'next/server';
import { supabaseServer, usaChiavePubblica } from '../../../lib/supabase-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const variabili = {
    NEXT_PUBLIC_SUPABASE_URL: !!process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: !!process.env.GEMINI_API_KEY,
  };

  const tabelle = {};
  for (const nome of ['taxa', 'fonti_testi', 'caratteri', 'proposte']) {
    const r = await supabaseServer.from(nome).select('id').limit(1);
    tabelle[nome] = r.error
      ? 'ERRORE ' + r.status + ' ' + r.statusText + ' | codice: ' + r.error.code + ' | ' + r.error.message + ' | ' + (r.error.hint || '')
      : 'ok';
  }

   let formaUrl = 'mancante';
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
    formaUrl = {
      protocollo: u.protocol,
      percorso: u.pathname,
      finisce_con_punto_supabase_co: u.hostname.endsWith('.supabase.co'),
      lunghezza_originale: process.env.NEXT_PUBLIC_SUPABASE_URL.length,
      lunghezza_senza_spazi: process.env.NEXT_PUBLIC_SUPABASE_URL.trim().length,
    };
  } catch (e) {
    formaUrl = 'non e un indirizzo valido';
  }

  return NextResponse.json({
    url_forma: formaUrl,
    versione: '4.0.0',
    variabili_presenti: variabili,
    chiave_usata: usaChiavePubblica ? 'pubblica' : 'di servizio',
    tabelle,
  });
}
