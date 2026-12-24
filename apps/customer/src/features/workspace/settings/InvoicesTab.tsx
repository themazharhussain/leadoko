'use client';

import { buttonClasses } from '@leadoko/ui/components/ui/buttonStyles';
import ListRow from '@leadoko/ui/components/ui/ListRow';
import PagedList from '@leadoko/ui/components/ui/PagedList';
import Panel from '@leadoko/ui/components/ui/Panel';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatMoney, formatMonth } from '@leadoko/ui/utils/format';
import { type Invoice, listInvoices } from '../data/billingApi';
import { workspaceKeys } from '../data/queryKeys';

/** Every invoice, newest first, read from Stripe; Download opens Stripe's PDF of it. Owners only (the API checks). */
export default function InvoicesTab() {
  const list = usePagedList({ queryKey: workspaceKeys.invoices(), fetchPage: (params) => listInvoices(params.cursor) });
  return (
    <div className="grid gap-3.5">
      <p className="m-0 text-muted">We also email every invoice to the workspace’s owners.</p>
      <PagedList
        list={list}
        empty={{
          title: 'No invoices yet',
          text: 'Your first invoice appears here when you choose a subscription.',
          art: 'invoices',
        }}
      >
        {(invoices) => (
          <Panel className="overflow-hidden">
            {invoices.map((invoice) => (
              <InvoiceRow key={invoice.id} invoice={invoice} />
            ))}
          </Panel>
        )}
      </PagedList>
    </div>
  );
}

function InvoiceRow({ invoice }: { invoice: Invoice }) {
  const paid = invoice.status === 'paid';
  return (
    <ListRow
      title={formatMonth(invoice.date)}
      detail={`Invoice ${invoice.number} · ${formatMoney(invoice.totalMinor, invoice.currency.toUpperCase())}${invoice.taxMinor > 0 ? ' including VAT' : ''}`}
      aside={
        <span className="flex items-center gap-3">
          <StatusTag tone={paid ? 'good' : 'waiting'}>{paid ? 'Paid' : 'Due'}</StatusTag>
          {invoice.pdfUrl ? (
            <a
              href={invoice.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: 'ghost', size: 'sm' })}
            >
              Download
            </a>
          ) : null}
        </span>
      }
    />
  );
}
