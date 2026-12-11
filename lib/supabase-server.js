// Collegamento a Supabase LATO SERVER (non importare mai nelle pagine del browser).
// Con SUPABASE_SERVICE_ROLE_KEY il server puo' scrivere anche nelle tabelle protette.
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const chiaveServizio = process.env.SUPABASE_SERVICE_ROLE_KEY;
const chiavePubblica = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const usaChiavePubblica = !chiaveServizio;

export const supabaseServer = createClient(url, chiaveServizio || chiavePubblica, {
  auth: { persistSession: false },
  // Next.js 14 ricorda le risposte: qui gli si dice di non farlo, per leggere sempre dati freschi
  global: {
    fetch: (indirizzo, opzioni = {}) => fetch(indirizzo, { ...opzioni, cache: 'no-store' }),
  },
});
