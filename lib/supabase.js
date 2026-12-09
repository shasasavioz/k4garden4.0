// Collegamento a Supabase per il BROWSER (solo chiave pubblica: vede solo cio' che le regole RLS permettono).
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);
