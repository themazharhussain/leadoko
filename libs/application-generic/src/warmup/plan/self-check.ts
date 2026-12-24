import {
  CHECK_CONVERSATION_REUSE,
  CHECK_PAIR_DENSITY,
  CHECK_RAMP_CLUSTER_SHARE,
  CHECK_SEND_SLOT_MINUTES,
  CHECK_SEND_SPIKE_SHARE,
} from '../shared/pattern-limits.js';

// The nightly look across the whole network for signs that mailboxes started acting alike (docs/warmup-patterns.md,
// Nightly self-check). It catches patterns nobody planned for: many emails in one five-minute slot, many mailboxes on
// one daily target, a conversation used too often. Each finding names what to look at; the job alerts and slows.

export type SelfCheckInput = {
  // Every warm-up email planned for tomorrow across the network.
  planned: { mailboxId: string; at: Date }[];
  // Each warming mailbox's target for tomorrow.
  targets: { mailboxId: string; target: number }[];
  // How often each conversation was sent in the last 7 days.
  conversationUses: { conversationId: string; uses: number }[];
  // Who emailed whom in the last 7 days (any number of times each).
  pairs?: { from: string; to: string }[];
};

export type Finding =
  | { kind: 'send_spike'; slot: string; emails: number }
  | { kind: 'ramp_cluster'; target: number; mailboxes: number }
  | { kind: 'conversation_reuse'; conversationId: string; uses: number }
  | { kind: 'network_density'; density: number; senders: number; receivers: number };

// Too few to judge: one mailbox or a handful of emails always looks "clustered".
const MIN_EMAILS = 50;
const MIN_MAILBOXES = 10;
const SLOT_MS = CHECK_SEND_SLOT_MINUTES * 60_000;

export function selfCheck(input: SelfCheckInput): Finding[] {
  return [
    ...sendSpikes(input.planned),
    ...rampClusters(input.targets),
    ...reused(input.conversationUses),
    ...density(input.pairs ?? []),
  ];
}

function sendSpikes(planned: SelfCheckInput['planned']): Finding[] {
  if (planned.length < MIN_EMAILS) return [];
  const slots = countBy(planned.map((p) => new Date(Math.floor(p.at.getTime() / SLOT_MS) * SLOT_MS).toISOString()));
  return [...slots]
    .filter(([, emails]) => emails > planned.length * CHECK_SEND_SPIKE_SHARE)
    .map(([slot, emails]) => ({ kind: 'send_spike', slot, emails }));
}

function rampClusters(targets: SelfCheckInput['targets']): Finding[] {
  if (targets.length < MIN_MAILBOXES) return [];
  return [...countBy(targets.map((t) => t.target))]
    .filter(([, mailboxes]) => mailboxes > targets.length * CHECK_RAMP_CLUSTER_SHARE)
    .map(([target, mailboxes]) => ({ kind: 'ramp_cluster', target, mailboxes }));
}

function reused(uses: SelfCheckInput['conversationUses']): Finding[] {
  return uses
    .filter((u) => u.uses > CHECK_CONVERSATION_REUSE)
    .map((u) => ({ kind: 'conversation_reuse', conversationId: u.conversationId, uses: u.uses }));
}

function density(pairs: { from: string; to: string }[]): Finding[] {
  const senders = new Set(pairs.map((p) => p.from)).size;
  const receivers = new Set(pairs.map((p) => p.to)).size;
  if (senders < MIN_MAILBOXES || receivers < MIN_MAILBOXES) return [];
  const value = new Set(pairs.map((p) => `${p.from}>${p.to}`)).size / (senders * receivers);
  return value > CHECK_PAIR_DENSITY
    ? [{ kind: 'network_density', density: Math.round(value * 100) / 100, senders, receivers }]
    : [];
}

function countBy<K>(values: K[]): Map<K, number> {
  const counts = new Map<K, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}
