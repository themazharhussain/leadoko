/** The public site's address, with no trailing slash. Every canonical URL, the sitemap and share images build on it. */
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

/** Where "Get help" and the legal pages send people. Undefined until NEXT_PUBLIC_CONTACT_EMAIL is set. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || undefined;

/**
 * Company facts shown on the site. Single source of truth: the legal pages,
 * footer and metadata all read from here.
 *
 * TODO: fill in before launch. Placeholders render as-is so they are easy to spot.
 */
export const SITE = {
  name: 'Leadoko',
  url: SITE_URL,
  /** The home page's title after "Leadoko | ", on search results, the tab and share cards. */
  homeTitle: 'Automated Cold Email and Lead Generation',
  keywords: [
    'cold email software',
    'automated outreach',
    'B2B lead generation',
    'email outreach tool',
    'sales prospecting',
    'find decision makers',
    'email warm up',
  ],
  locale: 'en_GB',
  tagline:
    'Outreach that sends from your own email accounts. We get them ready, do the sending, and only bother you when someone says yes.',
  description:
    'Tell Leadoko who you want to reach. It finds the right people, emails them from your inbox, follows up and tells you when someone says yes. Start free.',
  appHost: 'app.example.com',
  companyName: 'Leadoko',
  registeredAddress: '[registered address]',
  contactEmail: CONTACT_EMAIL ?? '[contact email]',
  legalUpdated: '28 October 2026',
  /** Last real change to the public pages, for the sitemap. Update when they change. */
  contentUpdated: '2026-10-19',
  trialDays: 14,
} as const;

/** Social profile URLs, used in links and in the home page's structured data. */
export const SOCIAL_LINKS = [
  // TODO: real profile URLs
  { label: 'LinkedIn', href: '#linkedin' },
  { label: 'Instagram', href: '#instagram' },
  { label: 'Facebook', href: '#facebook' },
] as const;
