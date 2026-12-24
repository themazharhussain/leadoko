import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import type { UsageService } from '../../usage/usage.service.js';
import type { PaidCallGate } from '../paid-call-gate.js';
import { fakeDb, fakeGate, fakeUsage, json, scriptedFetch } from '../test-fakes.js';
import { HunterClient } from './hunter.client.js';

const DAY_MS = 86_400_000;
const who = {};

function client(
  replies: (Response | Error)[],
  options: {
    off?: boolean;
    companies?: Record<string, unknown>[];
    people?: Record<string, unknown>[];
    key?: string;
    noCredits?: boolean;
  } = {}
) {
  const { fetch, requests } = scriptedFetch(replies);
  const gate = fakeGate(options.off);
  const usage = fakeUsage();
  const { db, companies, people } = fakeDb({ companies: options.companies, people: options.people });
  const hunter = new HunterClient(
    { HUNTER_API_KEY: options.key ?? 'hunter-key', HUNTER_CREDITS_DISABLED: options.noCredits ?? false },
    gate as unknown as PaidCallGate,
    usage as unknown as UsageService,
    fetch,
    db
  );
  return { hunter, requests, gate, usage, companies, people };
}

const domainSearchReply = (emails: Record<string, unknown>[]) =>
  json({ data: { domain: 'acme.co.uk', organization: 'Acme', emails }, meta: { results: emails.length } });

describe('HunterClient.findPeople', () => {
  it('calls Domain Search once, stores the people, and writes a paid ledger row', async () => {
    const { hunter, requests, usage, people } = client([
      domainSearchReply([
        { value: 'jo@acme.co.uk', type: 'personal', confidence: 90, first_name: 'Jo', position: 'Ops Director' },
      ]),
    ]);
    const found = await hunter.findPeople('acme.co.uk', who);
    expect(found.cached).toBe(false);
    expect(found.people.map((person) => person.email)).toEqual(['jo@acme.co.uk']);
    expect(found.company.lastSearchedAt).toBeInstanceOf(Date);
    expect(requests[0]?.url).toBe(
      'https://api.hunter.io/v2/domain-search?domain=acme.co.uk&limit=10&api_key=hunter-key'
    );
    expect(people.docs).toHaveLength(1);
    expect(usage.rows).toEqual([
      expect.objectContaining({
        provider: 'hunter',
        op: 'domain_search',
        costMicroUsd: 23_000,
        cached: false,
        result: '1 people',
      }),
    ]);
  });

  it('answers from the store within 90 days without a call, and writes a cached row', async () => {
    const companyId = newId();
    const { hunter, requests, usage } = client([], {
      companies: [
        { id: companyId, domain: 'acme.co.uk', lastSearchedAt: new Date(Date.now() - 10 * DAY_MS), noEmails: false },
      ],
      people: [{ companyId, email: 'jo@acme.co.uk' }],
    });
    const found = await hunter.findPeople('acme.co.uk', who);
    expect(found.cached).toBe(true);
    expect(found.people.map((person) => person.email)).toEqual(['jo@acme.co.uk']);
    expect(requests).toHaveLength(0);
    expect(usage.rows).toEqual([
      expect.objectContaining({ op: 'domain_search', costMicroUsd: 0, cached: true, result: '1 people' }),
    ]);
  });

  it('searches again once the stored result is older than 90 days', async () => {
    const { hunter, requests } = client([domainSearchReply([])], {
      companies: [{ domain: 'acme.co.uk', lastSearchedAt: new Date(Date.now() - 100 * DAY_MS), noEmails: false }],
    });
    await hunter.findPeople('acme.co.uk', who);
    expect(requests).toHaveLength(1);
  });

  it('remembers a company Hunter has nobody for, so it is never searched again', async () => {
    const { hunter, requests, usage } = client([domainSearchReply([])]);
    const first = await hunter.findPeople('empty.co.uk', who);
    expect(first.people).toEqual([]);
    expect(first.company.noEmails).toBe(true);
    const second = await hunter.findPeople('empty.co.uk', who);
    expect(second.cached).toBe(true);
    expect(requests).toHaveLength(1);
    expect(usage.rows.map((row) => row.result)).toEqual(['nobody', '0 people']);
  });

  it('makes no call and writes no row when paid calls are off', async () => {
    const { hunter, requests, usage } = client([domainSearchReply([])], { off: true });
    await expect(hunter.findPeople('acme.co.uk', who)).rejects.toMatchObject({ code: 'PAID_CALLS_OFF' });
    expect(requests).toHaveLength(0);
    expect(usage.rows).toHaveLength(0);
  });

  it('spends no credit when Hunter credits are off, but still answers from the store', async () => {
    const { hunter, requests, usage } = client([domainSearchReply([])], { noCredits: true });
    await expect(hunter.findPeople('acme.co.uk', who)).rejects.toMatchObject({ code: 'PAID_CALLS_OFF' });
    expect(requests).toHaveLength(0);
    expect(usage.rows).toHaveLength(0);

    const stored = client([], {
      noCredits: true,
      companies: [{ domain: 'known.co.uk', noEmails: true }],
    });
    await expect(stored.hunter.findPeople('known.co.uk', who)).resolves.toMatchObject({ people: [], cached: true });
    expect(stored.requests).toHaveLength(0);
  });

  it("turns Hunter's refusals into our codes and never keeps its words", async () => {
    const noCredits = client([json({ errors: [{ id: 'usage_limit_reached', code: 429, details: 'Buy more' }] }, 429)]);
    await expect(noCredits.hunter.findPeople('acme.co.uk', who)).rejects.toMatchObject({ code: 'HUNTER_NO_CREDITS' });
    const down = client([new Error('ECONNRESET')]);
    await expect(down.hunter.findPeople('acme.co.uk', who)).rejects.toMatchObject({ code: 'HUNTER_UNAVAILABLE' });
    const noKey = client([], { key: '' });
    await expect(noKey.hunter.findPeople('acme.co.uk', who)).rejects.toMatchObject({ code: 'PAID_CALLS_OFF' });
  });
});

describe('HunterClient.discover', () => {
  it("posts the filters, remembers every company's free counts and writes a free ledger row", async () => {
    const { hunter, requests, usage, companies } = client([
      json({
        data: [{ domain: 'a.co.uk', organization: 'A', emails_count: { personal: 2, total: 3 } }],
        meta: { results: 1 },
      }),
    ]);
    const page = await hunter.discover(
      {
        industries: ['Janitorial Services'],
        countries: ['GB'],
        cities: [],
        headcounts: [],
        keywords: [],
        excludeKeywords: [],
        excludeIndustries: [],
        companyTypes: [],
      },
      0,
      who
    );
    expect(page.companies).toHaveLength(1);
    expect(requests[0]?.init.method).toBe('POST');
    expect(JSON.parse(String(requests[0]?.init.body))).toMatchObject({
      industry: { include: ['Janitorial Services'] },
    });
    expect(companies.docs[0]).toMatchObject({ domain: 'a.co.uk', personalEmails: 2 });
    expect(usage.rows).toEqual([expect.objectContaining({ op: 'discover', costMicroUsd: 0 })]);
  });
});
