import type { QueueName } from '../queues/queue-names.js';

/** One queue's depth, as BullMQ counts it right now. */
export type QueueStats = {
  name: QueueName;
  waiting: number;
  active: number;
  delayed: number;
  // Finished jobs stay a day, failed ones a week (libs/application-generic/src/queues/queues.module.ts), so these are rolling windows.
  completed: number;
  failed: number;
};

/** Failed jobs that share a reason, so one root cause reads as one line however many jobs it broke. */
export type FailureGroup = {
  reason: string;
  queue: QueueName;
  count: number;
  firstSeen: string;
  lastSeen: string;
  sample: string;
};

/** The fields of a BullMQ job a failure group is built from. */
export type FailedJobFacts = {
  name: string;
  failedReason?: string;
  finishedOn?: number;
  timestamp: number;
};

const REASON_MAX = 120;

/**
 * Groups failed jobs by the first line of their reason. Provider errors carry ids and timestamps in later lines,
 * so grouping on the whole text would give one group per job.
 */
export function groupFailures(queue: QueueName, jobs: FailedJobFacts[]): FailureGroup[] {
  const groups = new Map<string, FailureGroup>();
  for (const job of jobs) {
    const reason = reasonOf(job);
    const seenAt = new Date(job.finishedOn ?? job.timestamp).toISOString();
    const group = groups.get(reason);
    if (!group) {
      groups.set(reason, { reason, queue, count: 1, firstSeen: seenAt, lastSeen: seenAt, sample: job.name });
      continue;
    }
    group.count += 1;
    if (seenAt < group.firstSeen) group.firstSeen = seenAt;
    if (seenAt > group.lastSeen) group.lastSeen = seenAt;
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

function reasonOf(job: FailedJobFacts): string {
  const firstLine = (job.failedReason ?? '').split('\n')[0]?.trim();
  return (firstLine || 'Unknown error').slice(0, REASON_MAX);
}
