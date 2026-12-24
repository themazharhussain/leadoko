// What a check said about an address (outreach.md §3): valid is used, risky only when the customer allows it,
// invalid never. unknown means the checker could not tell and the address is held until it can.
export const VERIFICATIONS = ['valid', 'risky', 'invalid', 'unknown'] as const;
export type Verification = (typeof VERIFICATIONS)[number];
