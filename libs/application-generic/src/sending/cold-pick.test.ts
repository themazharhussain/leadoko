import { describe, expect, it } from 'vitest';
import { pickSends } from './cold-pick.js';

const base = {
  dailyLimit: 30,
  newContacts: 5,
  reservedToday: 0,
  startedToday: 0,
  followUps: [],
  newLeads: [],
  companies: new Map(),
};

describe('pickSends', () => {
  it('sends every follow-up first, oldest step first, then new people up to the new-contact allowance', () => {
    const picks = pickSends({
      ...base,
      followUps: [
        { leadId: 'b', step: 2 },
        { leadId: 'a', step: 1 },
      ],
      newLeads: Array.from({ length: 8 }, (_, i) => ({ leadId: `n${i}`, companyDomain: `c${i}.com` })),
    });
    expect(picks.slice(0, 2)).toEqual([
      { leadId: 'a', step: 1, isNew: false },
      { leadId: 'b', step: 2, isNew: false },
    ]);
    expect(picks.filter((pick) => pick.isNew)).toHaveLength(5);
  });

  it('never goes over the daily limit, counting what was reserved already', () => {
    const picks = pickSends({
      ...base,
      dailyLimit: 4,
      reservedToday: 3,
      followUps: [
        { leadId: 'a', step: 1 },
        { leadId: 'b', step: 1 },
      ],
      newLeads: [{ leadId: 'n', companyDomain: 'c.com' }],
    });
    expect(picks).toEqual([{ leadId: 'a', step: 1, isNew: false }]);
  });

  it('starts at most one person per company a day and three per campaign, counting today so far', () => {
    const picks = pickSends({
      ...base,
      startedToday: 1,
      newLeads: [
        { leadId: 'a1', companyDomain: 'acme.com' },
        { leadId: 'a2', companyDomain: 'acme.com' },
        { leadId: 'b1', companyDomain: 'bolt.com' },
        { leadId: 'c1', companyDomain: 'cube.com' },
        { leadId: 'd1', companyDomain: 'dune.com' },
      ],
      companies: new Map([
        ['bolt.com', { startedToday: 1, inCampaign: 1 }],
        ['cube.com', { startedToday: 0, inCampaign: 3 }],
      ]),
    });
    expect(picks.map((pick) => pick.leadId)).toEqual(['a1', 'd1']);
  });

  it('starts nobody new when the allowance for new people is used up', () => {
    expect(pickSends({ ...base, startedToday: 5, newLeads: [{ leadId: 'n', companyDomain: 'c.com' }] })).toEqual([]);
  });
});
