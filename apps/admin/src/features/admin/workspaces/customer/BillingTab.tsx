'use client';

import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import type { Column } from '@leadoko/ui/components/ui/Table';
import { TEXT_BUTTON_CLASSES } from '@leadoko/ui/components/ui/TextButton';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatMoney, formatMonth, formatShortDate } from '@leadoko/ui/utils/format';
import { listWorkspaceInvoices } from '../../data/adminApi';
import { adminKeys } from '../../data/queryKeys';
import type { AdminInvoice, WorkspaceDetail } from '../../data/types';

const INVOICE_COLUMNS: Column<AdminInvoice>[] = [
  { key: 'month', header: 'Month', cell: (i) => formatMonth(i.date) },
  { key: 'number', header: 'Invoice', wideOnly: true, cell: (i) => i.number },
  { key: 'date', header: 'Date', wideOnly: true, cell: (i) => formatShortDate(i.date) },
  { key: 'amount', header: 'Amount', align: 'right', cell: (i) => formatMoney(i.totalMinor, i.currency.toUpperCase()) },
  {
    key: 'status',
    header: 'Status',
    cell: (i) => (
      <StatusTag tone={i.status === 'paid' ? 'good' : 'waiting'}>{i.status === 'paid' ? 'Paid' : 'Due'}</StatusTag>
    ),
  },
  {
    key: 'pdf',
    header: 'PDF',
    cell: (i) =>
      i.pdfUrl ? (
        <a href={i.pdfUrl} target="_blank" rel="noopener noreferrer" className={TEXT_BUTTON_CLASSES}>
          Download
        </a>
      ) : null,
  },
];

/** Every invoice, read from Stripe by our server (no Stripe login). Refunds stay in Stripe. */
export default function BillingTab({ detail }: { detail: WorkspaceDetail }) {
  const list = usePagedList({
    queryKey: adminKeys.workspaceInvoices(detail.id),
    fetchPage: (params) => listWorkspaceInvoices(detail.id, params.cursor),
  });

  return (
    <PagedTable
      caption="Invoices"
      density="dense"
      list={list}
      columns={INVOICE_COLUMNS}
      rowId={(i) => i.id}
      empty={{ title: 'No invoices yet.' }}
    />
  );
}
