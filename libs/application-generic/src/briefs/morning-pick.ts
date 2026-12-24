import type { Verification } from '../providers/shared/person.schema.js';
import { PEOPLE_TRIED_PER_COMPANY_MAX } from './limits.js';
import { verifyOutcome } from './verification-rules.js';

// The morning loop (outreach.md §6) as a pure function over small dependencies, so every branch (nobody found,
// search not counted, risky, all invalid, checker down) is tested with fakes and no money. The service supplies
// the real database and providers.

export type WaitingCompany = { id: string; domain: string; score: number };
export type CandidatePerson = { id: string; email: string };

export type PickDeps = {
  // The highest-scored company still waiting, or null.
  nextCompany: () => Promise<WaitingCompany | null>;
  // Counts one company search against today's search cap, and takes it back when the search cost nothing.
  countSearch: () => Promise<void>;
  uncountSearch: () => Promise<void>;
  // The people at the company, best first (choose-person.ts), with the AI's tie-break applied.
  peopleFor: (company: WaitingCompany) => Promise<CandidatePerson[]>;
  verify: (person: CandidatePerson) => Promise<Verification>;
  // True when another customer holds this person (contact_locks) or this customer already has them.
  alreadyTaken: (person: CandidatePerson) => Promise<boolean>;
  // Stores the pick and hands it on; the company leaves the waiting list as taken.
  takeLead: (company: WaitingCompany, person: CandidatePerson, verification: Verification) => Promise<void>;
  skipCompany: (company: WaitingCompany, reason: SkipCause) => Promise<void>;
};

export type SkipCause = 'nobody_found' | 'all_unusable' | 'checker_down' | 'provider_down';

export type MorningTally = {
  needed: number;
  taken: number;
  creditsUsed: number;
  checks: number;
  skipped: Record<string, number>;
  stoppedBecause?: 'done' | 'waitlist_empty' | 'checker_down' | 'provider_down' | 'nothing_needed';
};

export type MorningOptions = { allowRisky: boolean; need: number };

/** while found < need and the waiting list is not empty: take the best company, pay once, try its people in order. */
export async function runMorningPick(deps: PickDeps, options: MorningOptions): Promise<MorningTally> {
  const tally: MorningTally = { needed: options.need, taken: 0, creditsUsed: 0, checks: 0, skipped: {} };
  if (options.need <= 0) return { ...tally, stoppedBecause: 'nothing_needed' };

  while (tally.taken < options.need) {
    const company = await deps.nextCompany();
    if (!company) return { ...tally, stoppedBecause: 'waitlist_empty' };
    await deps.countSearch();
    tally.creditsUsed += 1;

    let people: CandidatePerson[];
    try {
      people = await deps.peopleFor(company);
    } catch {
      // Hunter down or out of credits (§10): the search does not count, the company stays waiting, the morning stops.
      await deps.uncountSearch();
      tally.creditsUsed -= 1;
      return { ...tally, stoppedBecause: 'provider_down' };
    }
    if (people.length === 0) {
      await deps.uncountSearch();
      tally.creditsUsed -= 1;
      await deps.skipCompany(company, 'nobody_found');
      count(tally, 'nobody_found');
      continue;
    }

    const outcome = await tryPeople(deps, options, company, people, tally);
    if (outcome === 'taken') {
      tally.taken += 1;
      continue;
    }
    if (outcome === 'checker_down') {
      // §10: hold unchecked, retry later. The search counts: it was made and is cached for next time.
      await deps.skipCompany(company, 'checker_down');
      return { ...tally, stoppedBecause: 'checker_down' };
    }
    await deps.skipCompany(company, 'all_unusable');
    count(tally, 'all_unusable');
  }
  return { ...tally, stoppedBecause: 'done' };
}

async function tryPeople(
  deps: PickDeps,
  options: MorningOptions,
  company: WaitingCompany,
  people: CandidatePerson[],
  tally: MorningTally
): Promise<'taken' | 'none' | 'checker_down'> {
  for (const person of people.slice(0, PEOPLE_TRIED_PER_COMPANY_MAX)) {
    if (await deps.alreadyTaken(person)) {
      count(tally, 'person_taken');
      continue;
    }
    let verification: Verification;
    try {
      tally.checks += 1;
      verification = await deps.verify(person);
    } catch {
      return 'checker_down';
    }
    const outcome = verifyOutcome(verification, options.allowRisky);
    if (outcome === 'hold') return 'checker_down';
    if (outcome === 'next_person') {
      count(tally, verification === 'risky' ? 'risky_not_allowed' : 'invalid_address');
      continue;
    }
    await deps.takeLead(company, person, verification);
    return 'taken';
  }
  return 'none';
}

function count(tally: MorningTally, reason: string): void {
  tally.skipped[reason] = (tally.skipped[reason] ?? 0) + 1;
}
