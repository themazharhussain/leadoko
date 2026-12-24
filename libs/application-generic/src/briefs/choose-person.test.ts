import { describe, expect, it } from 'vitest';
import { applyRanking, type PersonFacts, rankPeople, roleFit, shortlist } from './choose-person.js';

const roles = {
  departments: ['operations'],
  seniority: ['senior', 'executive'] as ('senior' | 'executive')[],
  titles: ['head of people'],
};

const person = (email: string, over: Partial<PersonFacts> = {}): PersonFacts => ({
  email,
  generic: false,
  hunterConfidence: 50,
  ...over,
});

describe('rankPeople', () => {
  it('puts personal addresses first, then the target role, then confidence and recency', () => {
    const ranked = rankPeople(
      [
        person('info@acme.co.uk', {
          generic: true,
          department: 'operations',
          seniority: 'executive',
          hunterConfidence: 99,
        }),
        person('sam@acme.co.uk', { department: 'sales', seniority: 'junior', hunterConfidence: 90 }),
        person('jo@acme.co.uk', { department: 'operations', seniority: 'senior', hunterConfidence: 60 }),
        person('ali@acme.co.uk', { department: 'operations', seniority: 'senior', hunterConfidence: 80 }),
        person('old@acme.co.uk', { verification: 'invalid', department: 'operations', seniority: 'executive' }),
      ],
      roles
    );
    expect(ranked.map((p) => p.email)).toEqual([
      'ali@acme.co.uk',
      'jo@acme.co.uk',
      'sam@acme.co.uk',
      'info@acme.co.uk',
    ]);
  });

  it('counts a title match as the department, and no seniority wish as a fit', () => {
    expect(roleFit(person('a@x.com', { title: 'Head of People', seniority: 'junior' }), roles)).toBe(1);
    expect(roleFit(person('a@x.com', { department: 'operations' }), { ...roles, seniority: [] })).toBe(2);
  });
});

describe('shortlist and applyRanking', () => {
  const ranked = rankPeople(
    [
      person('a@x.com', { department: 'operations', seniority: 'senior' }),
      person('b@x.com', { department: 'operations', seniority: 'executive' }),
      person('c@x.com', { department: 'sales' }),
      person('info@x.com', { generic: true }),
    ],
    roles
  );

  it('shortlists only the equally good personal ones for the AI tie-break', () => {
    expect(shortlist(ranked, roles).map((p) => p.email)).toEqual(['a@x.com', 'b@x.com']);
  });

  it('puts the AI order first and keeps everyone else as backups; no answer keeps the code order', () => {
    const listed = shortlist(ranked, roles);
    expect(applyRanking(ranked, listed, [1, 0]).map((p) => p.email)).toEqual([
      'b@x.com',
      'a@x.com',
      'c@x.com',
      'info@x.com',
    ]);
    expect(applyRanking(ranked, listed, null).map((p) => p.email)).toEqual([
      'a@x.com',
      'b@x.com',
      'c@x.com',
      'info@x.com',
    ]);
    // An index outside the shortlist is ignored rather than trusted.
    expect(applyRanking(ranked, listed, [7]).map((p) => p.email)).toEqual([
      'a@x.com',
      'b@x.com',
      'c@x.com',
      'info@x.com',
    ]);
  });
});
