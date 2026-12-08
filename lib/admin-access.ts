export function isAdminEmail(email: string | undefined, allowlist = process.env.ADMIN_EMAILS) {
  const normalized = email?.trim().toLowerCase();
  if (!normalized || !allowlist) return false;
  return allowlist.split(',').some((entry) => entry.trim().toLowerCase() === normalized);
}
