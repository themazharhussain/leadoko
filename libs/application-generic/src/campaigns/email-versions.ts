import { EMAIL_VERSIONS_MAX, VERSION_TRIAL_PEOPLE } from '../sending/limits.js';

// Which wording of an email a person gets (docs/campaigns.md, Versions). Pure, so the rules are tested directly.
// A person is given one version with their first email and keeps it for every reminder, so a thread never mixes
// wordings and each version's replies are its own.

export type Wording = { subject: string; body: string };
export type VersionedStep = Wording & { versions?: Wording[] };
export type VersionResult = { people: number; replied: number };

/** Every wording of one email: version A is the step itself, then B and C. */
export function wordingsOf(step: VersionedStep): Wording[] {
  return [{ subject: step.subject, body: step.body }, ...(step.versions ?? [])].slice(0, EMAIL_VERSIONS_MAX);
}

/** The wording this person gets for this email; an email with fewer versions than theirs falls back to A. */
export function wordingFor(step: VersionedStep, version: number): Wording {
  const wordings = wordingsOf(step);
  return wordings[version] ?? (wordings[0] as Wording);
}

/**
 * The version the next new person gets. While any version has gone to fewer than VERSION_TRIAL_PEOPLE, the one with
 * the fewest people (sharing them evenly); after that, the best reply rate, the earlier letter on a tie.
 */
export function pickVersion(results: readonly VersionResult[]): number {
  if (results.length <= 1) return 0;
  const inTrial = results.some((result) => result.people < VERSION_TRIAL_PEOPLE);
  let best = 0;
  for (let index = 1; index < results.length; index += 1) {
    const candidate = results[index] as VersionResult;
    const leader = results[best] as VersionResult;
    if (inTrial ? candidate.people < leader.people : replyRate(candidate) > replyRate(leader)) best = index;
  }
  return best;
}

function replyRate(result: VersionResult): number {
  return result.people ? result.replied / result.people : 0;
}
