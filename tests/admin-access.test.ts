import { NextRequest } from 'next/server';
import { afterEach, expect, test, vi } from 'vitest';
import { proxy } from '../proxy';

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser } }),
}));
vi.mock('../lib/supabase/settings', () => ({
  supabaseSettings: () => ({}),
  authCookieOptions: {},
}));

afterEach(() => {
  vi.unstubAllEnvs();
  getUser.mockReset();
});

test('redirects unauthenticated and non-admin requests to sign-in', async () => {
  vi.stubEnv('ADMIN_EMAILS', 'owner@example.com');
  getUser
    .mockResolvedValueOnce({ data: { user: null }, error: new Error('No session') })
    .mockResolvedValueOnce({ data: { user: { email: 'other@example.com' } }, error: null });

  for (const path of ['/admin', '/admin/events/new']) {
    const response = await proxy(new NextRequest(`https://example.com${path}`));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://example.com/admin/login');
  }
});

test('allows an authenticated allowlisted email with case and whitespace differences', async () => {
  vi.stubEnv('ADMIN_EMAILS', 'first@example.com, Owner@Example.com ');
  getUser.mockResolvedValue({ data: { user: { email: 'owner@example.com' } }, error: null });

  const response = await proxy(new NextRequest('https://example.com/admin'));
  expect(response.headers.get('x-middleware-next')).toBe('1');
});

test('keeps the sign-in page accessible without a session', async () => {
  const response = await proxy(new NextRequest('https://example.com/admin/login'));
  expect(response.headers.get('x-middleware-next')).toBe('1');
  expect(getUser).not.toHaveBeenCalled();
});
