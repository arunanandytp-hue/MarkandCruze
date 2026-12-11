import { privilegedDataClient } from './supabase/data';

export function clientIp(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
    || request.headers.get('cf-connecting-ip')?.trim();
  return realIp ? realIp.slice(0, 64) : 'unknown';
}

export async function checkBookingRateLimit(request: Request, email: string) {
  const client = privilegedDataClient();
  if (!client) return { allowed: true };

  const ip = clientIp(request);
  const checks: Array<{ key: string; windowSeconds: number; maxRequests: number }> = [
    ...(ip !== 'unknown' ? [{ key: `booking:ip:${ip}`, windowSeconds: 300, maxRequests: 15 }] : []),
    { key: `booking:email:${email.trim().toLowerCase()}`, windowSeconds: 300, maxRequests: 6 },
  ];

  for (const check of checks) {
    const { data, error } = await client.rpc('check_booking_rate_limit', {
      p_key: check.key,
      p_window_seconds: check.windowSeconds,
      p_max_requests: check.maxRequests,
    });
    if (error) {
      // Allow graceful fallback if migration 004 has not been applied yet.
      if (error.code === 'PGRST202' || error.code === '42883') return { allowed: true };
      console.error('Rate-limit RPC failed', error.code);
      return { allowed: true };
    }
    if (data === false) return { allowed: false };
  }

  return { allowed: true };
}
