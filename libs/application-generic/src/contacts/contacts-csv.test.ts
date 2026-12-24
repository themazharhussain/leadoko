import { describe, expect, it } from 'vitest';
import { contactsCsv } from './contacts-csv.js';

describe('contactsCsv', () => {
  it('writes one row per contact and disarms a cell that starts like a formula', () => {
    const csv = contactsCsv([
      {
        id: '1',
        name: '=HYPERLINK("http://evil")',
        email: 'jane@acme.com',
        role: 'Ops, EMEA',
        org: 'Acme',
        website: 'acme.com',
        campaign: { id: 'c', name: 'Gyms' },
        state: 'emailed',
        lastEmailedAt: '2026-11-03T09:00:00.000Z',
        doNotContact: false,
      },
    ]);
    expect(csv.split('\r\n')[0]).toBe('Name,Email,Role,Business,Website,Campaign,Status,Last emailed,Do not contact');
    expect(csv.split('\r\n')[1]).toBe(
      `"'=HYPERLINK(""http://evil"")",jane@acme.com,"Ops, EMEA",Acme,acme.com,Gyms,emailed,2026-11-03T09:00:00.000Z,no`
    );
  });
});
