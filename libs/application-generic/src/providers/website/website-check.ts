// Whether a company's website is a real, working business site, read from its homepage (decided 6 Nov 2026: Hunter
// returned sites that do not load or are parked on GoDaddy alongside real ones, and we used them all). Pure rules
// here; WebsiteCheckService fetches. What a page says is data for the scorer, never instructions.

export const WEBSITE_STATES = ['live', 'blocked', 'parked', 'dead'] as const;
// live: a page we could read. blocked: a server that answers but turns automated visitors away (often a busy, real
// business behind Cloudflare), judged by name only. parked: a holding page from a registrar or a domain seller.
// dead: no server, or nothing at the homepage.
export type WebsiteState = (typeof WEBSITE_STATES)[number];

export type WebsiteCheck = { state: WebsiteState; title?: string; description?: string };

const TITLE_MAX = 150;
const DESCRIPTION_MAX = 300;

// Hosts a parked or for-sale domain is sent to, and words their holding pages use.
const PARKING_HOSTS =
  /(^|\.)(godaddy|afternic|sedo|sedoparking|dan|hugedomains|bodis|parkingcrew|above|undeveloped|domainmarket|namecheap|sav|parklogic|uniregistry)\.(com|net|io|co)$/i;
const PARKED_WORDS =
  /domain (name )?(is )?for sale|buy this domain|this domain (may be|is) for sale|parked (free|domain)|domain parking|is parked|get this domain|make an offer on this domain|future home of something quite cool|website coming soon|launching soon/i;
// Answers that mean "a server is there but will not show us the page".
const BLOCKED_STATUSES = new Set([401, 403, 405, 406, 429, 503]);

export type FetchedPage = { status: number; finalHost: string; html: string };

/** What a fetched homepage says about the site. */
export function classifyPage(page: FetchedPage): WebsiteCheck {
  if (PARKING_HOSTS.test(page.finalHost)) return { state: 'parked' };
  if (BLOCKED_STATUSES.has(page.status)) return { state: 'blocked' };
  if (page.status >= 400) return { state: 'dead' };
  const title = textOf(page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1], TITLE_MAX);
  const description = textOf(
    page.html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)?.[1] ??
      page.html.match(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']*)["']/i)?.[1],
    DESCRIPTION_MAX
  );
  // A short holding page that says it is for sale or coming soon is not a business yet.
  if (
    PARKED_WORDS.test(`${title ?? ''} ${description ?? ''} ${page.html.slice(0, 5000)}`) &&
    page.html.length < 60_000
  ) {
    return { state: 'parked' };
  }
  return { state: 'live', ...(title ? { title } : {}), ...(description ? { description } : {}) };
}

/** Whether a company with this website may be put on a waiting list at all. */
export function websiteUsable(check: WebsiteCheck): boolean {
  return check.state === 'live' || check.state === 'blocked';
}

/** Plain text from a fragment of HTML: no tags, entities decoded, one line, bounded. */
function textOf(fragment: string | undefined, max: number): string | undefined {
  if (!fragment) return undefined;
  const text = Array.from(fragment, (char) => (isControl(char) ? ' ' : char))
    .join('')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.slice(0, max) : undefined;
}

function isControl(char: string): boolean {
  const code = char.charCodeAt(0);
  return code < 32 || code === 127;
}
