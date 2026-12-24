export const DOMAIN_PROVIDERS = ['google', 'microsoft', 'other'] as const;
export type DomainProvider = (typeof DOMAIN_PROVIDERS)[number];
export const DNS_STATES = ['passing', 'failing', 'unknown'] as const;
