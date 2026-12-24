// Who receives a domain's mail, judged from its MX hosts (docs/warmup-patterns.md, Provider split). Pure: the DNS
// lookup lives in domains/mail-provider-lookup.service.ts. Google and Microsoft are the two filters that matter for
// warm-up pairing; Zoho and Yahoo are cheap to tell apart and judge mail on their own; everything else is "other".

export const MAIL_PROVIDERS = ['google', 'microsoft', 'zoho', 'yahoo', 'other'] as const;
export type MailProvider = (typeof MAIL_PROVIDERS)[number];

// Free mail services whose domain alone says who runs them, so no MX lookup is needed.
const CONSUMER_PROVIDERS: Record<string, MailProvider> = {
  'gmail.com': 'google',
  'googlemail.com': 'google',
  'outlook.com': 'microsoft',
  'hotmail.com': 'microsoft',
  'live.com': 'microsoft',
  'msn.com': 'microsoft',
  'hotmail.co.uk': 'microsoft',
  'live.co.uk': 'microsoft',
  'yahoo.com': 'yahoo',
  'yahoo.co.uk': 'yahoo',
  'ymail.com': 'yahoo',
  'rocketmail.com': 'yahoo',
  'aol.com': 'yahoo',
  'aol.co.uk': 'yahoo',
};

// A business domain's mail servers say who hosts it. Patterns match the end of the host, so a look-alike such as
// "google.com.evil.net" never counts.
const MX_PATTERNS: [MailProvider, RegExp][] = [
  ['google', /(^|\.)(google\.com|googlemail\.com)$/i],
  ['microsoft', /\.mail\.protection\.outlook\.com$/i],
  ['zoho', /(^|\.)zoho(mail)?\.(com|eu|in|com\.au)$/i],
  ['yahoo', /(^|\.)yahoodns\.net$/i],
];

/** The provider a consumer domain belongs to, or undefined for a domain that needs its MX records read. */
export function consumerProvider(domain: string): MailProvider | undefined {
  return CONSUMER_PROVIDERS[domain.toLowerCase()];
}

/** The provider behind these MX hosts, or null when none is listed (the caller decides what no MX means). */
export function providerOfMx(mxHosts: string[]): MailProvider | null {
  if (mxHosts.length === 0) return null;
  const hosts = mxHosts.map((host) => host.trim().replace(/\.$/, ''));
  for (const [provider, pattern] of MX_PATTERNS) {
    if (hosts.some((host) => pattern.test(host))) return provider;
  }
  return 'other';
}

/** A domain's provider: a known consumer domain by name, else by its MX hosts. */
export function providerOfDomain(domain: string, mxHosts: string[]): MailProvider | null {
  return consumerProvider(domain) ?? providerOfMx(mxHosts);
}
