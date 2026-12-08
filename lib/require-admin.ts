import { redirect } from 'next/navigation';
import { isAdminEmail } from './admin-access';
import { adminAuthClient } from './supabase/server';

export async function requireAdmin(writable = false) {
  const client = await adminAuthClient(writable);
  const { data, error } = client ? await client.auth.getUser() : { data: null, error: null };

  if (!client || error || !data?.user || !isAdminEmail(data.user.email)) {
    redirect('/admin/login');
  }

  return { client, user: data.user };
}
