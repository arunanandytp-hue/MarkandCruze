'use server';

import { redirect } from 'next/navigation';
import { isAdminEmail } from '../../lib/admin-access';
import { requireAdmin } from '../../lib/require-admin';
import { adminAuthClient } from '../../lib/supabase/server';

export async function signIn(form: FormData) {
  const rawEmail = form.get('email');
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  const password = form.get('password');
  const client = await adminAuthClient(true);

  if (!client) redirect('/admin/login?error=setup');
  if (!isAdminEmail(email) || typeof password !== 'string' || !password || password.length > 1024) {
    redirect('/admin/login?error=credentials');
  }

  const { error, data } = await client.auth.signInWithPassword({ email, password });
  if (error) redirect('/admin/login?error=credentials');
  if (!isAdminEmail(data.user.email)) {
    await client.auth.signOut({ scope: 'local' });
    redirect('/admin/login?error=credentials');
  }

  redirect('/admin');
}

export async function signOut() {
  const { client } = await requireAdmin(true);
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) redirect('/admin?error=signout');
  redirect('/admin/login');
}
