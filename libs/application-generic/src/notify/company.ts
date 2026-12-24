// Who sends our emails and invoices: the same on every machine, so it lives here rather than in the settings.
// A detail left empty is left out of the email (the VAT number until Leadoko is VAT registered).
export const COMPANY = {
  legalName: 'Leadoko Ltd',
  address: '167-169 Great Portland Street, London, W1W 5PF',
  vatNumber: '',
} as const;
