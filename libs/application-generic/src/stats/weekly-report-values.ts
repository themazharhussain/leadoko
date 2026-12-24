import type { WeeklyReportValues } from '../notify/email-subjects.js';

// The weekly report's numbers written for people (docs/portal.md, Weekly summary), pure so the rates are tested
// without a database: delivered is sent less bounced, and each rate has one decimal place.

export type WeeklyFacts = {
  sent: number;
  sentLastWeek: number;
  bounced: number;
  opened: number;
  replies: number;
  // Replies nobody has answered or marked as dealt with yet.
  waiting: number;
  unsubscribed: number;
  outOfOffice: number;
  // The newest replies still waiting; `replyUrl` opens them in the app.
  waitingPeople: { name: string; company: string; snippet: string; replyUrl: string }[];
  campaigns: { name: string; sent: number; replies: number; waiting: number }[];
  usage: { used: number; allowance: number; resetDate: string };
};

export type WeeklyReportPerson = { firstName: string; weekStart: string; weekEnd: string; preferencesUrl: string };

export function weeklyReportValues(facts: WeeklyFacts, person: WeeklyReportPerson): WeeklyReportValues {
  const delivered = Math.max(0, facts.sent - facts.bounced);
  return {
    first_name: person.firstName,
    week_start: person.weekStart,
    week_end: person.weekEnd,
    sent: count(facts.sent),
    sent_change: change(facts.sent, facts.sentLastWeek),
    delivered: count(delivered),
    delivered_rate: percent(delivered, facts.sent),
    opened: count(facts.opened),
    open_rate: percent(facts.opened, delivered),
    replies: count(facts.replies),
    reply_rate: percent(facts.replies, delivered),
    waiting: count(facts.waiting),
    bounced: count(facts.bounced),
    bounce_rate: percent(facts.bounced, facts.sent),
    unsubscribed: count(facts.unsubscribed),
    out_of_office: count(facts.outOfOffice),
    interested_people: facts.waitingPeople.map(({ name, company, snippet, replyUrl }) => ({
      name,
      company,
      snippet,
      reply_url: replyUrl,
    })),
    campaigns: facts.campaigns.map((campaign) => ({
      name: campaign.name,
      sent: count(campaign.sent),
      replies: count(campaign.replies),
      waiting: count(campaign.waiting),
    })),
    emails_used: count(facts.usage.used),
    emails_allowance: count(facts.usage.allowance),
    usage_percent: String(Math.min(100, Math.round((facts.usage.used / Math.max(1, facts.usage.allowance)) * 100))),
    usage_reset_date: facts.usage.resetDate,
    preferences_url: person.preferencesUrl,
  };
}

const count = (value: number) => value.toLocaleString('en-GB');

/** "4.5": one decimal place, and 0 when there is nothing to divide by. */
function percent(part: number, whole: number): string {
  return whole > 0 ? String(Math.round((part / whole) * 1000) / 10) : '0';
}

/** "+12%" or "-3%" against last week; "new" when last week sent nothing. */
function change(now: number, before: number): string {
  if (before === 0) return now > 0 ? 'new' : '0%';
  const diff = Math.round(((now - before) / before) * 100);
  return `${diff > 0 ? '+' : ''}${diff}%`;
}
