import { describe, expect, it } from 'vitest';
import { AppError } from '../../errors/error-codes.js';
import type { UsageService } from '../../usage/usage.service.js';
import type { PaidCallGate } from '../paid-call-gate.js';
import { fakeGate, fakeUsage, json, scriptedFetch } from '../test-fakes.js';
import { ZapmailClient } from './zapmail.client.js';

const who = {};

function client(replies: (Response | Error)[], options: { key?: string | undefined } = {}) {
  const { fetch, requests } = scriptedFetch(replies);
  const gate = fakeGate();
  const usage = fakeUsage();
  const zapmail = new ZapmailClient(
    { ZAPMAIL_API_KEY: 'key' in options ? options.key : 'zm-key', ZAPMAIL_BASE_URL: 'https://api.zapmail.ai/api' },
    gate as unknown as PaidCallGate,
    usage as unknown as UsageService,
    fetch
  );
  return { zapmail, requests, gate, usage };
}

const code = (error: unknown) => (error instanceof AppError ? error.code : `not an AppError: ${String(error)}`);

describe('ZapmailClient.call', () => {
  it('sends the auth header, never follows redirects, and passes the gate first', async () => {
    const { zapmail, requests, gate } = client([json({ status: 200, data: { availableDomains: [] } })]);
    await zapmail.availableDomains('acme', ['com'], who);
    expect(gate.opened).toEqual(['zapmail']);
    const request = requests[0];
    expect(request?.url).toBe('https://api.zapmail.ai/api/v2/domains/available');
    expect(request?.init.redirect).toBe('manual');
    const headers = request?.init?.headers as Record<string, string> | undefined;
    expect(headers?.['x-auth-zapmail']).toBe('zm-key');
  });

  it('refuses to run without a key, before any request is made', async () => {
    const { zapmail, requests } = client([], { key: undefined });
    await expect(zapmail.walletBalanceMicroUsd()).rejects.toSatisfy((e) => code(e) === 'ZAPMAIL_REFUSED');
    expect(requests).toHaveLength(0);
  });

  it('maps an unreachable supplier to ZAPMAIL_UNAVAILABLE', async () => {
    const { zapmail } = client([new Error('ECONNRESET')]);
    await expect(zapmail.walletBalanceMicroUsd()).rejects.toSatisfy((e) => code(e) === 'ZAPMAIL_UNAVAILABLE');
  });

  it('refuses a redirect instead of replaying the auth header', async () => {
    const { zapmail } = client([new Response(null, { status: 302, headers: { location: 'https://evil' } })]);
    await expect(zapmail.walletBalanceMicroUsd()).rejects.toSatisfy((e) => code(e) === 'ZAPMAIL_REFUSED');
  });

  it('spots an error hidden inside an HTTP 200', async () => {
    const { zapmail } = client([json({ status: 422, message: 'domainIds required' })]);
    await expect(zapmail.ownedDomains()).rejects.toSatisfy((e) => code(e) === 'ZAPMAIL_REFUSED');
  });
});

describe('ZapmailClient.buyDomains', () => {
  it('buys from the wallet and writes the quoted cost to the ledger', async () => {
    const { zapmail, requests, usage } = client([json({ status: 200, message: 'purchased' })]);
    await zapmail.buyDomains([{ name: 'tryacme.com', years: 1 }], 12_990_000, who);
    expect(JSON.parse(String(requests[0]?.init.body))).toEqual({
      domains: [{ domainName: 'tryacme.com', years: 1 }],
      useWallet: true,
      enableDnsShield: false,
    });
    expect(usage.rows).toEqual([
      expect.objectContaining({ provider: 'zapmail', op: 'zm_domain_buy', costMicroUsd: 12_990_000 }),
    ]);
  });

  it('maps a wallet shortfall to ZAPMAIL_WALLET_LOW', async () => {
    const { zapmail } = client([json({ status: 400, message: 'Insufficient wallet balance' })]);
    await expect(zapmail.buyDomains([{ name: 'tryacme.com', years: 1 }], 12_990_000, who)).rejects.toSatisfy(
      (e) => code(e) === 'ZAPMAIL_WALLET_LOW'
    );
  });

  it('refuses a wallet buy that answers with a payment link: nothing may wait on a human click', async () => {
    const { zapmail } = client([json({ status: 200, message: 'pay here', paymentLink: 'https://invoice' })]);
    await expect(zapmail.buyDomains([{ name: 'tryacme.com', years: 1 }], 12_990_000, who)).rejects.toSatisfy(
      (e) => code(e) === 'ZAPMAIL_REFUSED'
    );
  });
});

describe('ZapmailClient.createMailboxes', () => {
  const box = { username: 'amy.field', firstName: 'Amy', lastName: 'Field', domainName: 'tryacme.com' };

  it('sends the provider as query and header, and returns the new ids', async () => {
    const { zapmail, requests } = client([json({ status: 200, data: ['id-1', 'id-2'] })]);
    const ids = await zapmail.createMailboxes('MICROSOFT', { d1: [box, { ...box, username: 'tom.r' }] }, who);
    expect(ids).toEqual(['id-1', 'id-2']);
    expect(requests[0]?.url).toContain('/v2/mailboxes?serviceProvider=MICROSOFT');
    const headers = requests[0]?.init?.headers as Record<string, string> | undefined;
    expect(headers?.['x-service-provider']).toBe('MICROSOFT');
  });

  it('refuses a bad username before anything is sent', async () => {
    const { zapmail, requests } = client([]);
    await expect(zapmail.createMailboxes('GOOGLE', { d1: [{ ...box, username: '.amy' }] }, who)).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
});

describe('ZapmailClient.ownedDomains', () => {
  it('filters by tag with page/limit pagination, never pageNumber/pageSize', async () => {
    const { zapmail, requests } = client([json({ status: 200, data: { domains: [], totalPages: 1 } })]);
    await zapmail.ownedDomains({ tagIds: ['t1'], contains: 'acme', page: 2 });
    const url = new URL(String(requests[0]?.url));
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('limit')).toBe('50');
    expect(url.searchParams.get('tagIds')).toBe('t1');
    expect(url.searchParams.get('contains')).toBe('acme');
    expect(url.searchParams.get('pageNumber')).toBeNull();
  });
});
