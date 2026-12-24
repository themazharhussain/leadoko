// The free trial every new workspace starts on (docs/billing.md): this many days or this many campaign emails,
// whichever runs out first. Each workspace keeps the trial it started with, so changing these numbers only affects
// workspaces made after the change.
export const TRIAL_DAYS = 14;
export const TRIAL_EMAILS = 100;

const DAY_MS = 86_400_000;

/** The billing account a workspace starts with, for an upsert's create: written once, never over an existing one. */
export function newTrialAccount(workspaceId: string, now: Date) {
  return {
    workspaceId,
    status: 'trial' as const,
    trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * DAY_MS),
    trialEmails: TRIAL_EMAILS,
    cancelAtPeriodEnd: false,
  };
}
