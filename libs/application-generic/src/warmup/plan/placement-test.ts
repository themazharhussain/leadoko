import {
  BRAKE_MIN_SAMPLE,
  BRAKE_READY_INBOX_RATE,
  PLACEMENT_FAIR_INBOX_RATE,
  PLACEMENT_RECOVERY_DAYS,
  PLACEMENT_SKIP_TO_DAY_FAIR,
  PLACEMENT_SKIP_TO_DAY_HEALTHY,
  PLACEMENT_TEST_DAILY_SENDS,
  PLACEMENT_TEST_DAYS,
} from '../shared/pattern-limits.js';
import type { Landings } from './brakes.js';

// The 3-day placement test (warmup.md §3 "existing inbox → 3-day placement test"): an inbox already in use when it
// is connected sends a short burst of ordinary warm-up email to seeds, and where it lands says where warm-up starts.
// Pure: the planner sends the days and stores the verdict. The sends are spread over days and read
// through the same placement recording as warm-up.

export const PLACEMENT_VERDICTS = ['healthy', 'fair', 'damaged', 'unknown'] as const;
export type PlacementVerdict = (typeof PLACEMENT_VERDICTS)[number];

export type PlacementResult = {
  verdict: PlacementVerdict;
  // Share of the test's mail that reached the inbox or a tab, mail that never arrived counted against; null with too
  // little to judge.
  inboxRate: number | null;
  // The warm-up day the inbox starts on.
  startDay: number;
  // Seeds help more (warmup.md §4 "recovery mode") until then; undefined when warm-up starts in normal mode.
  recoveryUntil?: Date;
};

/** How many test emails go today: the burst, or every seed free today when there are fewer. */
export function placementTestTarget(seedsAvailable: number): number {
  return Math.max(0, Math.min(PLACEMENT_TEST_DAILY_SENDS, seedsAvailable));
}

/** The test has sent all of its days; it is judged on the next plan, once the last day's mail has had time to land. */
export function placementTestComplete(daysPlanned: number): boolean {
  return daysPlanned >= PLACEMENT_TEST_DAYS;
}

/**
 * Where warm-up starts from where the test's mail landed: 85%+ skips to day 14, 70% to 85% to day 7, under 70% starts
 * at day 0 in recovery mode. Too little mail to judge (a seed shortage, sends that failed) proves nothing either way,
 * so warm-up starts at day 0 in normal mode.
 */
export function placementVerdict(landings: Landings, judgedAt: Date): PlacementResult {
  const { inbox, tab, spam, missing = 0 } = landings;
  const total = inbox + tab + spam + missing;
  if (total < BRAKE_MIN_SAMPLE) return { verdict: 'unknown', inboxRate: null, startDay: 0 };
  const inboxRate = (inbox + tab) / total;
  if (inboxRate >= BRAKE_READY_INBOX_RATE) {
    return { verdict: 'healthy', inboxRate, startDay: PLACEMENT_SKIP_TO_DAY_HEALTHY };
  }
  if (inboxRate >= PLACEMENT_FAIR_INBOX_RATE)
    return { verdict: 'fair', inboxRate, startDay: PLACEMENT_SKIP_TO_DAY_FAIR };
  const recoveryUntil = new Date(judgedAt.getTime() + PLACEMENT_RECOVERY_DAYS * 86_400_000);
  return { verdict: 'damaged', inboxRate, startDay: 0, recoveryUntil };
}
