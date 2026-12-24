import { z } from 'zod';

// The billing address on the payment form: who pays and where, for the invoice and for tax (Stripe Tax works the tax
// out from the country and postcode). No country is chosen for the customer; the postcode check follows the country.

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const US_ZIP = /^\d{5}(-\d{4})?$/;

export const billingAddressSchema = z
  .object({
    name: z.string().trim().min(1, 'Please type the name for the invoice.'),
    country: z.string().length(2, 'Please choose a country.'),
    line1: z.string().trim().min(1, 'Please type the first line of the address.'),
    line2: z.string().trim(),
    city: z.string().trim().min(1, 'Please type the town or city.'),
    postcode: z.string().trim(),
  })
  .superRefine((address, issues) => {
    const message = postcodeProblem(address.country, address.postcode);
    if (message) issues.addIssue({ code: 'custom', path: ['postcode'], message });
  });

export type BillingAddress = z.infer<typeof billingAddressSchema>;

export const EMPTY_ADDRESS: BillingAddress = { name: '', country: '', line1: '', line2: '', city: '', postcode: '' };

/** What the postcode box is called, and an example, for the chosen country. */
export function postcodeFor(country: string): { label: string; placeholder: string; optional: boolean } {
  if (country === 'GB') return { label: 'Postcode', placeholder: 'M1 1AE', optional: false };
  if (country === 'US') return { label: 'ZIP code', placeholder: '10001', optional: false };
  return { label: 'Postcode', placeholder: '', optional: true };
}

function postcodeProblem(country: string, postcode: string): string | null {
  if (country === 'GB' && !UK_POSTCODE.test(postcode)) return 'Please type a UK postcode, like SW1A\u00a01AA.';
  if (country === 'US' && !US_ZIP.test(postcode)) return 'Please type a ZIP code, for example 10001.';
  return null;
}

/** "sw1a1aa" → "SW1A 1AA": UK postcodes get their one space before the last three characters. */
export function tidyPostcode(country: string, postcode: string): string {
  const upper = postcode.trim().toUpperCase().replace(/\s+/g, ' ');
  if (country !== 'GB') return upper;
  const bare = upper.replace(/\s/g, '');
  return bare.length >= 5 && bare.length <= 7 ? `${bare.slice(0, -3)} ${bare.slice(-3)}` : upper;
}
