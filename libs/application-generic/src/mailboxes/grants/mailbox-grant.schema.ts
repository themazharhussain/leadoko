export const GRANT_PROVIDERS = ['google', 'microsoft'] as const;
export type GrantProvider = (typeof GRANT_PROVIDERS)[number];
export const GRANT_STATUSES = ['pending', 'active', 'invalid'] as const;
export type GrantStatus = (typeof GRANT_STATUSES)[number];
