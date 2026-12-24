import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { AppError } from '../../errors/error-codes.js';
import { type MailHostRules, mailHostRules } from './mail-host-rules.js';

// A customer types a mail server name, and our server connects to it. Without this check, "connect a mailbox" could
// make our server reach addresses inside our own network (SSRF). The name is resolved once, every address it gives
// must be public, and we then connect to that checked address, so a name that changes its answer after the check
// (DNS rebinding) cannot slip through.

export const IMAP_PORTS = new Set([993, 143]);
export const SMTP_PORTS = new Set([465, 587, 25, 2525]);

const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['192.88.99.0', 24],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  PRIVATE.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  // Tunnel and translation prefixes carry an IPv4 address inside, so one that points at our network would pass.
  ['64:ff9b::', 96],
  ['2001::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const) {
  PRIVATE.addSubnet(network, prefix, 'ipv6');
}
// No rule is needed for IPv4 written as IPv6 (::ffff:127.0.0.1): BlockList checks it against the IPv4 rules above.

export type Lookup = (host: string) => Promise<{ address: string; family: number }[]>;

const defaultLookup: Lookup = (host) => lookup(host, { all: true });

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return false;
  return !PRIVATE.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

/**
 * Resolves a mail server name and returns one public address to connect to, or refuses. The local sandbox's rules
 * (mail-host-rules.ts) also allow names like localhost that point at this machine.
 */
export async function publicAddressFor(
  host: string,
  resolve: Lookup = defaultLookup,
  rules: MailHostRules = mailHostRules()
): Promise<string> {
  const name = host.trim().toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(name) || (!name.includes('.') && !rules.allowPrivateHosts) || isIP(name)) {
    throw new AppError('MAILBOX_SERVER_NOT_ALLOWED', 'Enter the mail server name, for example imap.yourprovider.com.');
  }
  let addresses: { address: string }[];
  try {
    addresses = await resolve(name);
  } catch {
    throw new AppError('MAILBOX_SERVER_UNREACHABLE', `We could not find the server ${name}. Check the name.`);
  }
  // Every address must be public, not just the first: a name that also points inside would be refused anyway.
  if (addresses.length === 0) throw new AppError('MAILBOX_SERVER_NOT_ALLOWED');
  if (rules.allowPrivateHosts) return addresses[0]?.address ?? '';
  if (!addresses.every((entry) => isPublicAddress(entry.address))) throw new AppError('MAILBOX_SERVER_NOT_ALLOWED');
  return addresses[0]?.address ?? '';
}
