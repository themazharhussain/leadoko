// IMAP and SMTP settings for the providers we recognise (docs/sending.md, Other providers). A customer on one of
// these only types an address and a password; anyone else types their server settings.

export const SECURITY = ['tls', 'starttls'] as const;
export type Security = (typeof SECURITY)[number];
export type Server = { host: string; port: number; security: Security };
export type ServerSettings = { imap: Server; smtp: Server };

export const PRESETS = {
  gmail: servers('imap.gmail.com', 'smtp.gmail.com'),
  zoho: servers('imap.zoho.com', 'smtp.zoho.com'),
  zoho_eu: servers('imap.zoho.eu', 'smtp.zoho.eu'),
  zoho_in: servers('imap.zoho.in', 'smtp.zoho.in'),
  zoho_au: servers('imap.zoho.com.au', 'smtp.zoho.com.au'),
  namecheap: servers('mail.privateemail.com', 'mail.privateemail.com'),
  godaddy: servers('imap.secureserver.net', 'smtpout.secureserver.net'),
  yahoo: servers('imap.mail.yahoo.com', 'smtp.mail.yahoo.com'),
  aol: servers('imap.aol.com', 'smtp.aol.com'),
  icloud: { imap: { host: 'imap.mail.me.com', port: 993, security: 'tls' }, smtp: starttls('smtp.mail.me.com') },
  fastmail: servers('imap.fastmail.com', 'smtp.fastmail.com'),
  hostinger: servers('imap.hostinger.com', 'smtp.hostinger.com'),
  ionos: servers('imap.ionos.co.uk', 'smtp.ionos.co.uk'),
} satisfies Record<string, ServerSettings>;

export type PresetName = keyof typeof PRESETS;

// Shown on the connect screen as their own buttons; every other preset is found from the address.
export const LISTED_PRESETS: { preset: PresetName; label: string; passwordHelp: string }[] = [
  {
    preset: 'zoho',
    label: 'Zoho Mail',
    passwordHelp: 'With two-factor on, use an app password from accounts.zoho.com → Security → App Passwords.',
  },
  {
    preset: 'namecheap',
    label: 'Namecheap Private Email',
    passwordHelp: 'Use the mailbox password from your Namecheap Private Email account.',
  },
];

export const CONSUMER_DOMAINS: Record<string, PresetName> = {
  'yahoo.com': 'yahoo',
  'yahoo.co.uk': 'yahoo',
  'ymail.com': 'yahoo',
  'aol.com': 'aol',
  'icloud.com': 'icloud',
  'me.com': 'icloud',
  'mac.com': 'icloud',
  'fastmail.com': 'fastmail',
  'zohomail.com': 'zoho',
  'zohomail.eu': 'zoho_eu',
};

// A business domain's mail servers say who hosts it. Zoho's region matters: an EU account cannot log in at .com.
const MX_PRESETS: [RegExp, PresetName][] = [
  [/\.zoho\.eu$/i, 'zoho_eu'],
  [/\.zoho\.in$/i, 'zoho_in'],
  [/\.zoho\.com\.au$/i, 'zoho_au'],
  [/\.zoho\.com$/i, 'zoho'],
  [/\.privateemail\.com$/i, 'namecheap'],
  [/\.secureserver\.net$/i, 'godaddy'],
  [/\.hostinger\.com$/i, 'hostinger'],
  [/\.(ionos|1and1)\./i, 'ionos'],
  [/\.messagingengine\.com$/i, 'fastmail'],
  [/\.yahoodns\.net$/i, 'yahoo'],
];

/** The preset for an address, from its domain or its mail servers; undefined when we do not recognise it. */
export function presetFor(domain: string, mxHosts: string[]): PresetName | undefined {
  const consumer = CONSUMER_DOMAINS[domain.toLowerCase()];
  if (consumer) return consumer;
  for (const [pattern, preset] of MX_PRESETS) {
    if (mxHosts.some((host) => pattern.test(host))) return preset;
  }
  return undefined;
}

/** The usual encryption for a port, so a standard setup needs no thought. Never "none": that is not offered. */
export function securityForPort(port: number): Security {
  return port === 465 || port === 993 ? 'tls' : 'starttls';
}

function servers(imapHost: string, smtpHost: string): ServerSettings {
  return { imap: { host: imapHost, port: 993, security: 'tls' }, smtp: { host: smtpHost, port: 465, security: 'tls' } };
}

function starttls(host: string): Server {
  return { host, port: 587, security: 'starttls' };
}
