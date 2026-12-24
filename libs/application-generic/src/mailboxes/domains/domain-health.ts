import type { DnsState } from './dns-auth.js';

// A sending domain as a traffic light (docs/sending.md, Domain health). Green: SPF and DMARC pass and no receiving
// server has recently refused the domain's reputation. Amber: something to look at that is not stopping mail: DKIM
// not confirmed, a check that has not run or could not read DNS, or a bounce that named a blocklist or the sender's
// reputation (we do not check blocklists ourselves, docs/sending.md). Red: SPF or DMARC failing, which is what the
// DNS gate stops sending for. Pure, so every combination is a row in the test.

export const DOMAIN_HEALTHS = ['green', 'amber', 'red'] as const;
export type DomainHealth = (typeof DOMAIN_HEALTHS)[number];

export type DomainHealthInput = {
  state: DnsState;
  spf: boolean;
  dkim: boolean;
  dmarc: boolean;
  // Bounces in the last 30 days whose report named a blocklist or the sender's reputation.
  reputationBlocks: number;
};

export function domainHealth(input: DomainHealthInput): DomainHealth {
  if (input.state === 'failing' || (input.state === 'passing' && !(input.spf && input.dmarc))) return 'red';
  if (input.state === 'unknown') return 'amber';
  if (!input.dkim || input.reputationBlocks > 0) return 'amber';
  return 'green';
}
