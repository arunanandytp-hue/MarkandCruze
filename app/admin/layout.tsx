import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <div className="admin-surface min-h-[70vh]">{children}</div>;
}
