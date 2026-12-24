import { lookup } from 'node:dns/promises';
import type { LookupFunction } from 'node:net';
import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { Agent } from 'undici';
import { isPublicAddress } from '../../mailboxes/imap/public-host.js';
import { HTTP_FETCH, type HttpFetch } from '../http-fetch.js';
import { classifyPage, type FetchedPage, type WebsiteCheck } from './website-check.js';

// Reads a company's homepage once a month at most, for the whole platform: the answer lives on the shared company
// record (companies.website). Only public addresses are fetched, at every redirect, so a domain that points inside
// our network is never visited. The connection goes to the address that passed the check, so a name that answers
// differently the second time cannot redirect it.

const CHECK_CACHE_MS = 30 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 4;
const HTML_MAX_BYTES = 200_000;
// Says who we are, so a site owner can tell what visited.
const USER_AGENT = 'Mozilla/5.0 (compatible; Leadoko/1.0; +https://www.example.com)';

export type ResolveHost = (host: string) => Promise<{ address: string }[]>;
export const RESOLVE_HOST = Symbol('RESOLVE_HOST');
export const resolveHost: ResolveHost = (host) => lookup(host, { all: true });

/** A connection that can only reach one address; closed by the caller once the page has been read. */
export type PinnedConnection = { dispatcher: object; close: () => Promise<void> };
export type PinConnection = (address: string) => PinnedConnection;
export const PIN_CONNECTION = Symbol('PIN_CONNECTION');

/** Answers every name lookup of a connection with the checked address, so no second lookup can pick another. */
export function pinnedLookup(address: string): LookupFunction {
  const family = address.includes(':') ? 6 : 4;
  return (_host, options, callback) => {
    if (options.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };
}

export const pinConnection: PinConnection = (address) => {
  const agent = new Agent({ connect: { lookup: pinnedLookup(address) } });
  return { dispatcher: agent, close: () => agent.close() };
};

@Injectable()
export class WebsiteCheckService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(HTTP_FETCH) private readonly fetch: HttpFetch,
    @Inject(RESOLVE_HOST) private readonly resolve: ResolveHost,
    @Inject(PIN_CONNECTION) private readonly pin: PinConnection
  ) {}

  /** The company's website, from the shared record when checked in the last month, else fetched now and stored. */
  async check(domain: string, now = new Date()): Promise<WebsiteCheck> {
    const known = await this.db.company.findUnique({ where: { domain }, select: { website: true } });
    const website = known?.website;
    if (website?.checkedAt && now.getTime() - website.checkedAt.getTime() < CHECK_CACHE_MS) {
      return { state: website.state, title: website.title, description: website.description };
    }
    const result = await this.fetchHomepage(domain);
    await this.db.company.updateMany({ where: { domain }, data: { website: { ...result, checkedAt: now } } });
    return result;
  }

  private async fetchHomepage(domain: string): Promise<WebsiteCheck> {
    for (const scheme of ['https', 'http'] as const) {
      const page = await this.follow(`${scheme}://${domain}/`).catch(() => null);
      if (page) return classifyPage(page);
    }
    return { state: 'dead' };
  }

  /** GETs the URL, following redirects by hand so every hop is checked to be on the public internet. */
  private async follow(start: string): Promise<FetchedPage> {
    let url = new URL(start);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Not a web address');
      const connection = this.pin(await this.publicAddress(url.hostname));
      try {
        const response = await this.fetch(url.toString(), {
          redirect: 'manual',
          headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          dispatcher: connection.dispatcher,
        } as RequestInit);
        const location = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && location) {
          url = new URL(location, url);
          continue;
        }
        return { status: response.status, finalHost: url.hostname.toLowerCase(), html: await readSome(response) };
      } finally {
        await connection.close().catch(() => undefined);
      }
    }
    throw new Error('Too many redirects');
  }

  /** The first address of the name, after every address it gives has been checked to be public. */
  private async publicAddress(host: string): Promise<string> {
    const addresses = await this.resolve(host);
    const first = addresses[0]?.address;
    if (!first || !addresses.every((entry) => isPublicAddress(entry.address))) throw new Error('Not a public address');
    return first;
  }
}

/** The start of the page only: enough for its title and description, never a whole large page in memory. */
async function readSome(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < HTML_MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).toString('utf8');
}
