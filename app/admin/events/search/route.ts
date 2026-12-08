import { isAdminEmail } from '../../../../lib/admin-access';
import { adminAuthClient } from '../../../../lib/supabase/server';

const cache = new Map<string, unknown>();
let nextRequest = 0;

export async function GET(request: Request) {
  const client = await adminAuthClient();
  const auth = await client?.auth.getUser();
  if (auth?.error || !isAdminEmail(auth?.data.user?.email)) {
    return Response.json({ error: 'Sign in again to search.' }, { status: 401 });
  }

  const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (query.length < 3 || query.length > 200) {
    return Response.json({ error: 'Enter 3 to 200 characters.' }, { status: 400 });
  }

  const key = query.toLowerCase();
  if (cache.has(key)) return Response.json(cache.get(key));
  const now = Date.now();
  if (now < nextRequest) {
    return Response.json({ error: 'Wait a second and search again.' }, { status: 429 });
  }
  nextRequest = now + 1000;

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5' }).toString();
    const response = await fetch(url, {
      headers: { 'User-Agent': 'MarkAndCruze-Admin-Event-Location' },
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Geocoding unavailable');
    const results = await response.json();
    if (cache.size >= 200) cache.clear();
    cache.set(key, results);
    return Response.json(results);
  } catch {
    return Response.json({ error: 'Search is unavailable. Drop a pin or enter coordinates manually.' }, { status: 502 });
  }
}
