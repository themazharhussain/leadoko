import { describe, expect, it } from 'vitest';
import type { Verification } from '../providers/shared/person.schema.js';
import { type CandidatePerson, type PickDeps, runMorningPick, type WaitingCompany } from './morning-pick.js';

// A small in-memory world: a waiting list, people per company, a check result per address.

type World = {
  companies: WaitingCompany[];
  people: Record<string, CandidatePerson[] | Error>;
  checks: Record<string, Verification | Error>;
  taken: Set<string>;
  log: string[];
};

function world(over: Partial<World> = {}): World {
  return { companies: [], people: {}, checks: {}, taken: new Set(), log: [], ...over };
}

function deps(w: World): PickDeps {
  return {
    nextCompany: async () => w.companies.shift() ?? null,
    peopleFor: async (company) => {
      const people = w.people[company.domain] ?? [];
      if (people instanceof Error) throw people;
      return people;
    },
    verify: async (person) => {
      const check = w.checks[person.email] ?? 'valid';
      if (check instanceof Error) throw check;
      return check;
    },
    alreadyTaken: async (person) => w.taken.has(person.email),
    takeLead: async (company, person, verification) => {
      w.log.push(`lead ${person.email} ${verification} (${company.domain})`);
    },
    skipCompany: async (company, reason) => {
      w.log.push(`skip ${company.domain} ${reason}`);
    },
  };
}

const company = (domain: string, score = 80): WaitingCompany => ({ id: domain, domain, score });
const person = (email: string): CandidatePerson => ({ id: email, email });

describe('runMorningPick', () => {
  it('takes the best person at each company until the need is met, one search per company', async () => {
    const w = world({
      companies: [company('a.com'), company('b.com'), company('c.com')],
      people: { 'a.com': [person('x@a.com')], 'b.com': [person('y@b.com')] },
    });
    const tally = await runMorningPick(deps(w), { allowRisky: false, need: 2, maxSearches: 100 });
    expect(tally).toMatchObject({ needed: 2, taken: 2, creditsUsed: 2, checks: 2, stoppedBecause: 'done' });
    expect(w.log).toEqual(['lead x@a.com valid (a.com)', 'lead y@b.com valid (b.com)']);
    expect(w.companies.map((c) => c.domain)).toEqual(['c.com']);
  });

  it('does not count the search when Hunter finds nobody and moves to the next company', async () => {
    const w = world({ companies: [company('empty.com'), company('b.com')], people: { 'b.com': [person('y@b.com')] } });
    const tally = await runMorningPick(deps(w), { allowRisky: false, need: 1, maxSearches: 100 });
    expect(w.log).toEqual(['skip empty.com nobody_found', 'lead y@b.com valid (b.com)']);
    expect(tally).toMatchObject({ taken: 1, creditsUsed: 1, skipped: { nobody_found: 1 } });
  });

  it('tries the next person on invalid, skips risky unless allowed, and counts the search when all fail', async () => {
    const w = world({
      companies: [company('a.com')],
      people: { 'a.com': [person('bad@a.com'), person('maybe@a.com'), person('ok@a.com')] },
      checks: { 'bad@a.com': 'invalid', 'maybe@a.com': 'risky' },
    });
    await runMorningPick(deps(w), { allowRisky: false, need: 1, maxSearches: 100 });
    expect(w.log.at(-1)).toBe('lead ok@a.com valid (a.com)');

    const strict = world({
      companies: [company('a.com')],
      people: { 'a.com': [person('bad@a.com'), person('maybe@a.com')] },
      checks: { 'bad@a.com': 'invalid', 'maybe@a.com': 'risky' },
    });
    const tally = await runMorningPick(deps(strict), { allowRisky: false, need: 1, maxSearches: 100 });
    expect(strict.log).toEqual(['skip a.com all_unusable']);
    expect(tally).toMatchObject({
      taken: 0,
      creditsUsed: 1,
      checks: 2,
      skipped: { invalid_address: 1, risky_not_allowed: 1, all_unusable: 1 },
      stoppedBecause: 'waitlist_empty',
    });

    const lenient = world({
      companies: [company('a.com')],
      people: { 'a.com': [person('maybe@a.com')] },
      checks: { 'maybe@a.com': 'risky' },
    });
    await runMorningPick(deps(lenient), { allowRisky: true, need: 1, maxSearches: 100 });
    expect(lenient.log.at(-1)).toBe('lead maybe@a.com risky (a.com)');
  });

  it('skips a person another customer holds, without a check', async () => {
    const w = world({
      companies: [company('a.com')],
      people: { 'a.com': [person('held@a.com'), person('free@a.com')] },
      taken: new Set(['held@a.com']),
    });
    const tally = await runMorningPick(deps(w), { allowRisky: false, need: 1, maxSearches: 100 });
    expect(tally.checks).toBe(1);
    expect(tally.skipped).toEqual({ person_taken: 1 });
    expect(w.log.at(-1)).toBe('lead free@a.com valid (a.com)');
  });

  it('spends nothing when nothing is needed', async () => {
    const idle = world({ companies: [company('a.com')] });
    expect(await runMorningPick(deps(idle), { allowRisky: false, need: 0, maxSearches: 100 })).toMatchObject({
      stoppedBecause: 'nothing_needed',
    });
    expect(idle.log).toEqual([]);
  });

  it('holds everything when the checker is down, and stops without counting the search when Hunter is down', async () => {
    const down = world({
      companies: [company('a.com')],
      people: { 'a.com': [person('x@a.com')] },
      checks: { 'x@a.com': new Error('timeout') },
    });
    const held = await runMorningPick(deps(down), { allowRisky: false, need: 2, maxSearches: 100 });
    expect(held).toMatchObject({ taken: 0, creditsUsed: 1, stoppedBecause: 'checker_down' });
    expect(down.log).toEqual(['skip a.com checker_down']);

    const unknown = world({
      companies: [company('a.com')],
      people: { 'a.com': [person('x@a.com')] },
      checks: { 'x@a.com': 'unknown' },
    });
    expect((await runMorningPick(deps(unknown), { allowRisky: true, need: 1, maxSearches: 100 })).stoppedBecause).toBe(
      'checker_down'
    );

    const hunter = world({ companies: [company('a.com')], people: { 'a.com': new Error('HUNTER_NO_CREDITS') } });
    const stopped = await runMorningPick(deps(hunter), { allowRisky: false, need: 2, maxSearches: 100 });
    expect(stopped).toMatchObject({ taken: 0, creditsUsed: 0, stoppedBecause: 'provider_down' });
    expect(hunter.log).toEqual([]);
  });

  it("stops when the day's search cap is reached, before taking another company off the list", async () => {
    const w = world({ companies: [company('a.com'), company('b.com')] });
    const tally = await runMorningPick(deps(w), { allowRisky: false, need: 3, maxSearches: 0 });
    expect(tally).toMatchObject({ taken: 0, creditsUsed: 0, stoppedBecause: 'search_cap' });
    expect(w.companies).toHaveLength(2);
  });
});
