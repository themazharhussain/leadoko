import type { Metadata } from 'next';
import AuditLogPage from '@/features/admin/audit/AuditLogPage';

// The dashboard shell waits for the signed-in person before showing this page, so it can't render instantly.
export const instant = false;

export const metadata: Metadata = { title: 'Audit log' };

export default function Page() {
  return <AuditLogPage />;
}
