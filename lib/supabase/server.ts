import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { authCookieOptions, supabaseSettings } from './settings';

export async function adminAuthClient(writable = false) {
  const settings = supabaseSettings();
  if (!settings) return null;
  const store = await cookies();

  return createServerClient(settings.url, settings.key, {
    cookieOptions: authCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (updates) => {
        // Server components receive refreshed cookies from the proxy.
        if (!writable) return;
        for (const { name, value, options } of updates) store.set(name, value, options);
      },
    },
  });
}
