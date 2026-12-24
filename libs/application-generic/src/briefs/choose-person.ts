import type { SearchPlan } from '../providers/ai/lead-prompts.js';
import type { Verification } from '../providers/shared/person.schema.js';

// Choosing the person at a company (outreach.md §9), pure. The code makes the order; the AI only breaks ties among
// the top of it, by index, and never names an address itself.

export type PersonFacts = {
  email: string;
  generic: boolean;
  hunterConfidence: number;
  title?: string | null;
  department?: string | null;
  seniority?: string | null;
  lastSeenAt?: Date | null;
  verification?: Verification;
};

export type TargetRoles = SearchPlan['targetRoles'];

/**
 * §9: personal addresses before generic ones; then the brief's department and seniority; then Hunter's confidence
 * and how recently the address was seen. Addresses already known invalid are left out.
 */
export function rankPeople<T extends PersonFacts>(people: T[], roles: TargetRoles): T[] {
  return people
    .filter((person) => person.verification !== 'invalid')
    .map((person, index) => ({ person, index, fit: roleFit(person, roles) }))
    .sort((a, b) => {
      if (a.person.generic !== b.person.generic) return a.person.generic ? 1 : -1;
      if (a.fit !== b.fit) return b.fit - a.fit;
      if (a.person.hunterConfidence !== b.person.hunterConfidence) {
        return b.person.hunterConfidence - a.person.hunterConfidence;
      }
      const seenA = a.person.lastSeenAt?.getTime() ?? 0;
      const seenB = b.person.lastSeenAt?.getTime() ?? 0;
      if (seenA !== seenB) return seenB - seenA;
      return a.index - b.index;
    })
    .map((entry) => entry.person);
}

/** 2 for the target department and seniority, 1 for one of them, 0 for neither; a title match counts as department. */
export function roleFit(person: PersonFacts, roles: TargetRoles): number {
  const department = (person.department ?? '').toLowerCase();
  const title = (person.title ?? '').toLowerCase();
  const departmentFits =
    roles.departments.some((wanted) => department.includes(wanted.toLowerCase())) ||
    roles.titles.some((wanted) => title.includes(wanted.toLowerCase()));
  const seniorityFits = roles.seniority.length === 0 || roles.seniority.includes(person.seniority as never);
  return (departmentFits ? 1 : 0) + (seniorityFits ? 1 : 0);
}

/** The people worth asking the AI about: the best few personal ones that fit equally well. */
export function shortlist<T extends PersonFacts>(ranked: T[], roles: TargetRoles, max = 5): T[] {
  const top = ranked[0];
  if (!top) return [];
  const topFit = roleFit(top, roles);
  return ranked.filter((person) => !person.generic && roleFit(person, roles) === topFit).slice(0, max);
}

/** Puts the AI's order at the front, then everyone else in the code's order, so a tie-break never drops a backup. */
export function applyRanking<T>(ranked: T[], shortlisted: T[], aiOrder: number[] | null): T[] {
  if (!aiOrder) return ranked;
  const first = aiOrder.map((index) => shortlisted[index]).filter((person): person is T => person !== undefined);
  const chosen = new Set(first);
  return [...first, ...ranked.filter((person) => !chosen.has(person))];
}
