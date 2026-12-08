import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isAdminEmail } from './lib/admin-access';
import { authCookieOptions, supabaseSettings } from './lib/supabase/settings';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === '/admin/login' || path === '/admin/login/') return NextResponse.next();

  const settings = supabaseSettings();
  const loginUrl = new URL('/admin/login', request.url);
  if (!settings) return NextResponse.redirect(loginUrl);

  let response = NextResponse.next({ request });
  const client = createServerClient(settings.url, settings.key, {
    cookieOptions: authCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (updates, headers) => {
        for (const { name, value } of updates) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of updates) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  const { data, error } = await client.auth.getUser();
  if (!error && isAdminEmail(data.user?.email)) return response;

  const redirect = NextResponse.redirect(loginUrl, 303);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  redirect.headers.set('Cache-Control', 'private, no-store');
  return redirect;
}

export const config = { matcher: ['/admin/:path*'] };
