import { Resolver } from 'node:dns/promises';

// Checks a sending domain's SPF, DKIM and DMARC records (docs/sending.md, Domain records). Google and Yahoo require
// SPF and DMARC from bulk senders, and missing records are the most common silent reason mail lands in spam.
//
// SPF and DMARC can be read straight from DNS, so they decide whether a domain passes. DKIM cannot: its key sits
// under a name its owner chose, and DNS has no way to list them. We try the names the domain's mail provider uses,
// then common ones. Finding a key proves DKIM; finding none proves nothing, so DKIM is "not confirmed", never
// "missing", and never fails a domain on its own.

export type DnsState = 'passing' | 'failing' | 'unknown';

export type DnsAuthResult = {
  domain: string;
  state: DnsState;
  spf: { found: boolean; record?: string; duplicate: boolean };
  dkim: { status: 'found' | 'not_confirmed'; selectors: string[] };
  // `inheritedFrom` is set when a subdomain has no record and its parent domain's policy covers it.
  dmarc: { found: boolean; policy?: string; inheritedFrom?: string };
  mx: boolean;
  // True when DNS failed for a reason other than "no such record" (timeout, server failure). The domain is then
  // "unknown", so a DNS hiccup never reads as a broken domain.
  lookupError: boolean;
  // Plain-words fixes, for the customer.
  problems: string[];
};

/** TXT records (chunks joined) or MX hosts for a name; `transient` when the lookup failed for another reason. */
export type DnsLookups = {
  txt: (name: string) => Promise<{ records: string[]; transient: boolean }>;
  mx: (name: string) => Promise<string[]>;
};

// Names a provider publishes its DKIM key under, keyed by part of its MX or SPF host. These are fixed per provider,
// so who handles a domain's mail usually tells us exactly where to look.
const PROVIDER_SELECTORS: [string, string[]][] = [
  ['google.com', ['google']],
  ['googlemail.com', ['google']],
  ['outlook.com', ['selector1', 'selector2']],
  ['microsoft.com', ['selector1', 'selector2']],
  ['zoho', ['zoho', 'zmail']],
  ['messagingengine.com', ['fm1', 'fm2', 'fm3']],
  ['privateemail.com', ['default']],
  ['secureserver.net', ['default', 'dkim']],
  ['hostinger', ['hostingermail-a', 'hostingermail-b']],
  ['ionos', ['ionos1']],
  ['icloud.com', ['sig1']],
  ['yahoodns.net', ['s1024', 's2048']],
  ['sendgrid.net', ['s1', 's2']],
  ['resend.com', ['resend']],
  ['mailgun.org', ['mailo', 'smtp', 'k1']],
];

const COMMON_SELECTORS = ['google', 'selector1', 'selector2', 'default', 'dkim', 'mail', 'k1', 's1', 's2', 'zoho'];
const MAX_SELECTORS = 24;
// Tried this many at a time; a batch that finds a key ends the search, so most domains cost one round.
const SELECTOR_BATCH = 8;
const LOOKUP_TIMEOUT_MS = 5_000;

export async function checkDomainAuth(domain: string, lookups: DnsLookups = systemLookups()): Promise<DnsAuthResult> {
  const name = domain.trim().toLowerCase();
  const [rootTxt, mxHosts] = await Promise.all([lookups.txt(name), lookups.mx(name)]);

  const spfRecords = rootTxt.records.filter((record) => /^v=spf1(\s|$)/i.test(record));
  const dmarc = await findDmarc(name, lookups);
  const dkimSelectors = await findDkim(name, selectorHints(spfRecords[0] ?? '', mxHosts), lookups);

  const lookupError = rootTxt.transient || dmarc.transient;
  const result: DnsAuthResult = {
    domain: name,
    state: 'unknown',
    spf: { found: spfRecords.length > 0, record: spfRecords[0], duplicate: spfRecords.length > 1 },
    dkim: { status: dkimSelectors.length > 0 ? 'found' : 'not_confirmed', selectors: dkimSelectors },
    dmarc: { found: dmarc.found, policy: dmarc.policy, inheritedFrom: dmarc.inheritedFrom },
    mx: mxHosts.length > 0,
    lookupError,
    problems: [],
  };
  result.problems = problemsOf(result);
  // Two SPF records is an SPF error: receiving servers treat it as no SPF at all.
  const spfWorks = result.spf.found && !result.spf.duplicate;
  result.state = lookupError ? 'unknown' : spfWorks && result.dmarc.found ? 'passing' : 'failing';
  return result;
}

async function findDmarc(domain: string, lookups: DnsLookups) {
  // A subdomain without its own record is covered by its parent's policy, so walk up until one answers.
  const labels = domain.split('.');
  for (let start = 0; start <= labels.length - 2; start++) {
    const candidate = labels.slice(start).join('.');
    const { records, transient } = await lookups.txt(`_dmarc.${candidate}`);
    if (transient) return { found: false, transient: true };
    const record = records.find((txt) => /^v=DMARC1(\s*;|\s*$)/i.test(txt));
    if (record) {
      return {
        found: true,
        transient: false,
        policy: /(?:^|;)\s*p\s*=\s*([a-z]+)/i.exec(record)?.[1]?.toLowerCase(),
        inheritedFrom: candidate === domain ? undefined : candidate,
      };
    }
  }
  return { found: false, transient: false };
}

async function findDkim(domain: string, candidates: string[], lookups: DnsLookups): Promise<string[]> {
  const selectors = [...new Set([...candidates, ...COMMON_SELECTORS])].slice(0, MAX_SELECTORS);
  for (let start = 0; start < selectors.length; start += SELECTOR_BATCH) {
    const batch = selectors.slice(start, start + SELECTOR_BATCH);
    const answers = await Promise.all(
      batch.map(async (selector) => ({ selector, ...(await lookups.txt(`${selector}._domainkey.${domain}`)) }))
    );
    const found = answers.filter((answer) => answer.records.some(isDkimKey)).map((answer) => answer.selector);
    if (found.length > 0) return found;
  }
  return [];
}

// A real key has a non-empty p= value; "p=" alone means the key was withdrawn.
function isDkimKey(txt: string): boolean {
  return /(^|;)\s*p\s*=\s*[A-Za-z0-9+/]{20,}/.test(txt) || /^v=DKIM1/i.test(txt);
}

function selectorHints(spfRecord: string, mxHosts: string[]): string[] {
  const hosts = [...mxHosts, ...spfRecord.split(/\s+/).map((part) => part.replace(/^[a-z]+:/i, ''))].map((host) =>
    host.toLowerCase()
  );
  return PROVIDER_SELECTORS.filter(([fragment]) => hosts.some((host) => host.includes(fragment))).flatMap(
    ([, selectors]) => selectors
  );
}

function problemsOf(result: DnsAuthResult): string[] {
  if (result.lookupError) return ['We could not read this domain’s DNS just now. We will check again later.'];
  const problems: string[] = [];
  if (!result.spf.found) {
    problems.push(
      `No SPF record. Add a TXT record on ${result.domain} starting with v=spf1, exactly as your email provider shows.`
    );
  } else if (result.spf.duplicate) {
    problems.push(`${result.domain} has two SPF records, so mail servers ignore both. Merge them into one.`);
  }
  if (!result.dmarc.found) {
    problems.push(`No DMARC record. Add a TXT record at _dmarc.${result.domain}, for example: v=DMARC1; p=none`);
  }
  if (result.dkim.status === 'not_confirmed') {
    problems.push("We could not confirm DKIM. Make sure DKIM signing is turned on in your email provider's settings.");
  }
  return problems;
}

/** Real DNS, with a timeout. "No such name" or "no record" is a real answer; anything else is transient. */
export function systemLookups(): DnsLookups {
  const resolver = hardenedResolver();
  return {
    txt: async (name) => {
      try {
        return { records: (await resolver.resolveTxt(name)).map((chunks) => chunks.join('')), transient: false };
      } catch (error) {
        return { records: [], transient: !absent(error) };
      }
    },
    // MX only guides the DKIM search here, so a failure never changes the verdict.
    mx: async (name) => (await mxHosts(name, resolver)).hosts,
  };
}

/** A domain's MX hosts, lowest preference first; `transient` when DNS failed for a reason other than "no record". */
export async function mxHosts(name: string, resolver = hardenedResolver()): Promise<MxHosts> {
  try {
    const records = await resolver.resolveMx(name);
    return {
      hosts: records.sort((a, b) => a.priority - b.priority).map((record) => record.exchange),
      transient: false,
    };
  } catch (error) {
    return { hosts: [], transient: !absent(error) };
  }
}

export type MxHosts = { hosts: string[]; transient: boolean };

function hardenedResolver(): Resolver {
  return new Resolver({ timeout: LOOKUP_TIMEOUT_MS, tries: 2 });
}

function absent(error: unknown): boolean {
  return ['ENOTFOUND', 'ENODATA'].includes((error as { code?: string }).code ?? '');
}
