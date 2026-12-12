import { createClient } from '@supabase/supabase-js';

let supabase;

export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Не настроена база данных. Заполните SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY.');
  }
  if (!supabase) {
    supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return supabase;
}
