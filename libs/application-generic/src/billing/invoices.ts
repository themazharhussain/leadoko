import type { StripeClient } from './stripe.client.js';

const INVOICES_PER_PAGE = 12;

export type InvoiceView = {
  id: string;
  number: string;
  date: string;
  totalMinor: number;
  // The VAT inside totalMinor; 0 while Leadoko is not VAT registered.
  taxMinor: number;
  currency: string;
  status: string;
  pdfUrl: string | null;
};

/** One page of a Stripe customer's invoices, newest first, read with our key. Drafts are not shown. */
export async function listInvoices(
  stripe: StripeClient,
  customerId: string,
  after?: string
): Promise<{ items: InvoiceView[]; nextCursor: string | null }> {
  const page = await stripe.invoices.list({
    customer: customerId,
    limit: INVOICES_PER_PAGE,
    ...(after ? { starting_after: after } : {}),
  });
  const items = page.data
    .filter((invoice) => invoice.status !== 'draft' && invoice.id)
    .map((invoice) => ({
      id: invoice.id ?? '',
      number: invoice.number ?? '',
      date: new Date(invoice.created * 1000).toISOString(),
      totalMinor: invoice.total,
      taxMinor: (invoice.total_taxes ?? []).reduce((sum, each) => sum + each.amount, 0),
      currency: invoice.currency,
      status: invoice.status ?? 'open',
      pdfUrl: invoice.invoice_pdf ?? null,
    }));
  return { items, nextCursor: page.has_more ? (page.data.at(-1)?.id ?? null) : null };
}
