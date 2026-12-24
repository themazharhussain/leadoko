import { type CompanyRoom, companyHasRoom } from '../leads/lead-rules.js';

// What one ready mailbox sends today (docs/campaigns.md): every follow-up due, then new first emails while the day's
// limits allow. Pure: the planner service gathers the candidates and reserves what this picks.

export type FollowUpCandidate = { leadId: string; step: number };
export type NewCandidate = { leadId: string; companyDomain: string };

export type PickInput = {
  // What the mailbox may still do today: its cold limit and new-people allowance, less what is already reserved.
  dailyLimit: number;
  newContacts: number;
  reservedToday: number;
  startedToday: number;
  followUps: FollowUpCandidate[];
  newLeads: NewCandidate[];
  // Per domain, how many people were started on today (workspace-wide) and in this campaign so far.
  companies: Map<string, CompanyRoom>;
};

export type SendPick = { leadId: string; step: number; isNew: boolean };

/** Follow-ups first, oldest step first; then new people, at most one per company and within every limit. */
export function pickSends(input: PickInput): SendPick[] {
  let room = Math.max(0, input.dailyLimit - input.reservedToday);
  const picks: SendPick[] = [];
  for (const followUp of [...input.followUps].sort((a, b) => a.step - b.step)) {
    if (room === 0) return picks;
    picks.push({ leadId: followUp.leadId, step: followUp.step, isNew: false });
    room -= 1;
  }

  let newRoom = Math.min(room, Math.max(0, input.newContacts - input.startedToday));
  const started = new Map<string, CompanyRoom>();
  for (const lead of input.newLeads) {
    if (newRoom === 0) break;
    const company = started.get(lead.companyDomain) ??
      input.companies.get(lead.companyDomain) ?? { startedToday: 0, inCampaign: 0 };
    if (!companyHasRoom(company)) continue;
    started.set(lead.companyDomain, { startedToday: company.startedToday + 1, inCampaign: company.inCampaign + 1 });
    picks.push({ leadId: lead.leadId, step: 0, isNew: true });
    newRoom -= 1;
  }
  return picks;
}
