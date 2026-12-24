import { describe, expect, it } from 'vitest';
import {
  createMailboxesBody,
  parseAvailability,
  parseMailboxList,
  parseOwnedDomains,
  parsePurchase,
  parseWalletBalance,
  readEnvelope,
  usdToMicroUsd,
} from './zapmail-api.js';

describe('usdToMicroUsd', () => {
  it('reads a dollars string to integer micro-USD', () => {
    expect(usdToMicroUsd('12.99')).toBe(12_990_000);
    expect(usdToMicroUsd('3.8')).toBe(3_800_000);
    expect(usdToMicroUsd('299')).toBe(299_000_000);
  });

  it('refuses anything that is not a plain price', () => {
    for (const bad of ['', '-1', '1,299.00', '12.999', 'free', '1e3']) {
      expect(() => usdToMicroUsd(bad), bad).toThrow();
    }
  });
});

describe('readEnvelope', () => {
  it('accepts a success envelope and hands back its data', () => {
    const result = readEnvelope(200, { status: 200, message: 'ok', data: { a: 1 } });
    expect(result).toEqual({ ok: true, data: { a: 1 }, message: 'ok' });
  });

  it('spots an error hidden inside an HTTP 200', () => {
    const result = readEnvelope(200, { status: 422, message: 'domainIds required' });
    expect(result).toEqual({ ok: false, failure: 'refused', message: 'domainIds required' });
  });

  it('classifies a wallet shortfall by its message, whatever the status', () => {
    const result = readEnvelope(200, { status: 400, message: 'Insufficient wallet balance' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure).toBe('wallet_low');
  });

  it('maps 429 to rate_limited and 5xx to unavailable', () => {
    const limited = readEnvelope(429, { message: 'slow down' });
    const down = readEnvelope(503, null);
    expect(!limited.ok && limited.failure).toBe('rate_limited');
    expect(!down.ok && down.failure).toBe('unavailable');
  });

  it('trusts the HTTP status over a success envelope on a 4xx', () => {
    const result = readEnvelope(403, { status: 200, message: 'not permitted' });
    expect(result.ok).toBe(false);
  });
});

describe('parseAvailability', () => {
  it('reads the exact match and similar names with both prices', () => {
    const found = parseAvailability({
      exactMatch: { domainName: 'BrightMobile.com', status: 'UNAVAILABLE', domainPrice: '12.99', renewPrice: '15.99' },
      availableDomains: [
        {
          domainName: 'rewyldmobile.live',
          status: 'AVAILABLE',
          isPremiumDomain: false,
          domainPrice: '3.82',
          renewPrice: '57.22',
        },
      ],
    });
    expect(found.exact).toEqual({
      name: 'brightmobile.com',
      available: false,
      premium: false,
      buyMicroUsd: 12_990_000,
      renewMicroUsd: 15_990_000,
    });
    expect(found.similar[0]?.renewMicroUsd).toBe(57_220_000);
  });

  it('copes with no exact match and an empty list', () => {
    expect(parseAvailability({})).toEqual({ exact: null, similar: [] });
  });
});

describe('parseOwnedDomains', () => {
  it('reads ids, string counts and tag names', () => {
    const list = parseOwnedDomains({
      totalPages: 2,
      domains: [
        {
          id: 'd1',
          domain: 'Brackenfieldtech.com',
          status: 'ACTIVE',
          forwardTo: null,
          dmarcEmail: 'Oliver.Hayes@brackenfieldtech.com',
          assignedMailboxesCount: '5',
          tags: [{ id: 't1', name: 'seeds' }],
        },
      ],
    });
    expect(list.totalPages).toBe(2);
    expect(list.domains[0]).toEqual({
      id: 'd1',
      name: 'brackenfieldtech.com',
      status: 'ACTIVE',
      forwardTo: null,
      dmarcEmail: 'oliver.hayes@brackenfieldtech.com',
      assignedMailboxes: 5,
      tagNames: ['seeds'],
    });
  });
});

describe('createMailboxesBody', () => {
  const box = { username: 'amy.field', firstName: 'Amy', lastName: 'Field', domainName: 'tryharbour.com' };

  it('keys the body by domain id with Zapmail field names', () => {
    expect(createMailboxesBody({ d1: [box] })).toEqual({
      d1: [{ firstName: 'Amy', lastName: 'Field', mailboxUsername: 'amy.field', domainName: 'tryharbour.com' }],
    });
  });

  it('refuses usernames Zapmail would refuse: edge or doubled separators', () => {
    for (const username of ['.amy', 'amy.', 'a..b', 'a_-b', 'Amy']) {
      expect(() => createMailboxesBody({ d1: [{ ...box, username }] }), username).toThrow();
    }
  });

  it('refuses a domain with no mailboxes, as Zapmail does', () => {
    expect(() => createMailboxesBody({ d1: [] })).toThrow();
  });
});

describe('parseMailboxList', () => {
  it('flattens domains, derives missing addresses and keeps secrets intact', () => {
    const list = parseMailboxList({
      purchasedMailboxes: 100,
      availableMailboxes: 85,
      msSubAdminDetails: [{ domainId: 'd2', email: 'Zapmail-Admin@millbrook.com', password: 'p', secret: 's' }],
      domains: [
        {
          domain: 'Brackenfieldtech.com',
          mailboxes: [
            {
              id: 'm1',
              username: 'oliver.hayes',
              firstName: 'Oliver',
              lastName: 'Hayes',
              status: 'ACTIVE',
              password: 'pw',
              appPassword: 'ap',
              secret: 'tt',
              recoveryEmail: 'r@x.co',
            },
            { id: 'm2', email: 'Sophie.Ward@brackenfieldtech.com', status: 'CREATING_PASSWORD', appPassword: null },
          ],
        },
      ],
    });
    expect(list.purchased).toBe(100);
    expect(list.available).toBe(85);
    expect(list.mailboxes.map((m) => m.email)).toEqual([
      'oliver.hayes@brackenfieldtech.com',
      'sophie.ward@brackenfieldtech.com',
    ]);
    expect(list.mailboxes[0]).toMatchObject({ appPassword: 'ap', totpSecret: 'tt', recoveryEmail: 'r@x.co' });
    expect(list.mailboxes[1]).toMatchObject({ firstName: '', appPassword: null });
    expect(list.msAdmins[0]).toEqual({
      domainId: 'd2',
      email: 'zapmail-admin@millbrook.com',
      password: 'p',
      totpSecret: 's',
    });
  });
});

describe('parsePurchase', () => {
  it('surfaces a payment link when one comes back', () => {
    expect(parsePurchase({ message: 'ok', paymentLink: 'https://pay' })).toEqual({
      message: 'ok',
      paymentLink: 'https://pay',
    });
    expect(parsePurchase({ message: 'done' })).toEqual({ message: 'done', paymentLink: null });
    expect(parsePurchase(null)).toEqual({ message: '', paymentLink: null });
  });
});

describe('parseWalletBalance', () => {
  it('reads the shapes seen in the wild, in dollars', () => {
    expect(parseWalletBalance({ walletBalance: 25.5 })).toBe(25_500_000);
    expect(parseWalletBalance({ balance: '10' })).toBe(10_000_000);
    expect(parseWalletBalance(3)).toBe(3_000_000);
  });

  it('answers unknown, never zero, for a shape it has not seen', () => {
    expect(parseWalletBalance({ funds: 10 })).toBeNull();
    expect(parseWalletBalance('plenty')).toBeNull();
  });
});
