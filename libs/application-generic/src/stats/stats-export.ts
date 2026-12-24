import type { InboxStatsReply } from './stats.service.js';
import { toCsv } from './stats-csv.js';

// The CSV download of the per-inbox numbers (docs/portal.md, Export): one row per inbox and a totals row, with the
// same words the dashboard uses, so a spreadsheet and the screen never disagree.

const HEADER = [
  'Email account',
  'Name',
  'Status',
  'Warm-up day',
  'Inbox rate (of 100)',
  'Sent today',
  'Daily limit',
  'Full volume on',
  'Warm-up emails sent',
  'Warm-up emails received',
  'Cold emails sent',
  'Follow-ups',
  'Replies',
  'Bounces',
  'Opt-outs',
];

export function inboxStatsCsv(stats: InboxStatsReply): string {
  const rows = stats.items.map((inbox) => [
    inbox.address,
    inbox.displayName ?? '',
    inbox.status,
    inbox.warmupDay ?? '',
    inbox.score ?? '',
    inbox.sentToday ?? 0,
    inbox.dailyLimit ?? 0,
    inbox.fullVolumeOn ?? '',
    inbox.warmup.sent,
    inbox.warmup.received,
    inbox.cold.sent,
    inbox.cold.followUps,
    inbox.cold.replies,
    inbox.cold.bounces,
    inbox.cold.optOuts,
  ]);
  const { totals } = stats;
  rows.push([
    `Total (last ${stats.days} days)`,
    '',
    '',
    '',
    '',
    stats.items.reduce((sum, inbox) => sum + (inbox.sentToday ?? 0), 0),
    stats.items.reduce((sum, inbox) => sum + (inbox.dailyLimit ?? 0), 0),
    '',
    totals.warmup.sent,
    totals.warmup.received,
    totals.cold.sent,
    totals.cold.followUps,
    totals.cold.replies,
    totals.cold.bounces,
    totals.cold.optOuts,
  ]);
  return toCsv(HEADER, rows);
}
