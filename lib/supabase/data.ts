import { createClient } from '@supabase/supabase-js';
import { supabaseSettings } from './settings';

export function publicDataClient() {
  const settings = supabaseSettings();
  return settings && createClient(settings.url, settings.key);
}

export function privilegedDataClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) : null;
}
