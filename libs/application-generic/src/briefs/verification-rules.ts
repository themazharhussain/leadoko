import type { Verification } from '../providers/shared/person.schema.js';

// outreach.md §6: valid → lead ready; risky (catch-all) → only if the customer allows risky, else the next person;
// invalid → the next person; unknown (checker down) → hold, nothing is sent (§10).

export type VerifyOutcome = 'use' | 'next_person' | 'hold';

export function verifyOutcome(verification: Verification, allowRisky: boolean): VerifyOutcome {
  switch (verification) {
    case 'valid':
      return 'use';
    case 'risky':
      return allowRisky ? 'use' : 'next_person';
    case 'invalid':
      return 'next_person';
    default:
      return 'hold';
  }
}
