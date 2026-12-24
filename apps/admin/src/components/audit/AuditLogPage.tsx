'use client';

import Drawer from '@leadoko/ui/components/ui/Drawer';
import FactList from '@leadoko/ui/components/ui/FactList';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { type Column } from '@leadoko/ui/components/ui/Table';
import { formatDateTime } from '@leadoko/ui/utils/format';
import { listAuditLog } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import AdminList from '@/components/AdminList';
import Mono from '@/components/Mono';
import { useAdminList } from '@/hooks/useAdminList';
import type { AuditEntry } from '@/types/types';
import { auditFacts } from './auditDetails';

/** What the API filters on: "staff" (their actions and support visits) or "billing" (plans and payments). */
const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'staff', label: 'Staff only' },
  { value: 'billing', label: 'Billing' },
];

// Plan changes and payments are logged by Stripe's webhooks, with "stripe" as the author.
const byWords = (entry: AuditEntry) => (entry.userId === 'stripe' ? 'Stripe' : (entry.userEmail ?? entry.userId));

const STAFF_PREFIXES = ['support.', 'admin.', 'user.role.'];
const isStaff = (entry: AuditEntry) => STAFF_PREFIXES.some((prefix) => entry.action.startsWith(prefix));

const COLUMNS: Column<AuditEntry>[] = [
  { key: 'at', header: 'When', cell: (e) => <span className="tabular-nums">{formatDateTime(e.at)}</span> },
  {
    key: 'action',
    header: 'Action',
    cell: (e) => (
      <span className="inline-flex items-center gap-2">
        <Mono>{e.action}</Mono>
        {isStaff(e) ? <StatusTag tone="info">Staff</StatusTag> : null}
      </span>
    ),
  },
  { key: 'by', header: 'By', wideOnly: true, cell: byWords },
  {
    key: 'target',
    header: 'Target',
    wideOnly: true,
    showIf: (e) => e.targetId !== undefined,
    cell: (e) => (e.targetId ? <Mono>{e.targetId}</Mono> : '–'),
  },
  { key: 'workspace', header: 'Workspace', wideOnly: true, cell: (e) => e.workspaceName },
];

/** Every change by customers and staff, newest first; only one customer's inside their page. */
export default function AuditLogPage({ workspaceId }: { workspaceId?: string }) {
  const page = useAdminList({
    queryKey: adminKeys.auditLog(),
    fetchPage: listAuditLog,
    statusParam: 'action',
    filters: { workspaceId },
  });
  const open = page.open;

  return (
    <AdminList
      group={workspaceId ? undefined : 'system'}
      intro="Every change by customers and staff, newest first."
      filters={{ title: 'Action', options: FILTERS, value: page.status, onChange: page.setStatus }}
    >
      <PagedTable
        caption="Audit log"
        density="dense"
        list={page.list}
        columns={COLUMNS}
        rowId={(e) => e.id}
        onOpen={page.setOpen}
        empty={{ title: 'Nothing logged yet.' }}
      />
      {open ? (
        <Drawer
          title={<Mono>{open.action}</Mono>}
          subtitle={formatDateTime(open.at)}
          onClose={() => page.setOpen(null)}
        >
          <FactList
            variant="plain"
            facts={[
              { term: 'By', detail: byWords(open) },
              { term: 'Workspace', detail: open.workspaceName },
              ...(open.targetId ? [{ term: 'Target', detail: <Mono>{open.targetId}</Mono> }] : []),
              ...(open.details ? auditFacts(open.details) : []),
            ]}
          />
        </Drawer>
      ) : null}
    </AdminList>
  );
}
