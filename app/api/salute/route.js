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
    const { count, error } = await supabaseServer
      .from(nome)
      .select('*', { count: 'exact', head: true });
    tabelle[nome] = error ? 'ERRORE: ' + error.message : 'ok (' + (count ?? 0) + ' righe)';
  }

  return NextResponse.json({
    versione: '4.0.0',
    variabili_presenti: variabili,
    chiave_usata: usaChiavePubblica ? 'pubblica' : 'di servizio',
    tabelle,
  });
}
