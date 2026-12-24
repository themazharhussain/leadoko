import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { ZAPMAIL_ADDON_BOX_MICRO_USD } from '../../usage/costs.js';
import { UsageService } from '../../usage/usage.service.js';
import type { Attribution } from '../attribution.js';
import { HTTP_FETCH, type HttpFetch } from '../http-fetch.js';
import { PROVIDER_TIMEOUT_MS } from '../limits.js';
import { PaidCallGate } from '../paid-call-gate.js';
import {
  createdIdsSchema,
  createMailboxesBody,
  type DomainOffer,
  type ListedMailbox,
  type MailboxList,
  type NewMailbox,
  type OwnedDomain,
  parseAvailability,
  parseMailboxList,
  parseOwnedDomains,
  parsePurchase,
  parseWalletBalance,
  readEnvelope,
  ZAPMAIL_PAGE_LIMIT,
  type ZapmailFailure,
  type ZapmailProvider,
} from './zapmail-api.js';

// The only code that calls Zapmail (CLAUDE.md, Paid Providers). Every call goes through the gate (rate limit and the
// paid-calls switch), never follows a redirect (the auth header would be replayed to wherever it points), and writes
// a usage_ledger row where money moved. Secrets in replies are passed straight to the caller to seal, never logged.

const FAILURE_CODES: Record<
  ZapmailFailure,
  'ZAPMAIL_WALLET_LOW' | 'PROVIDER_RATE_LIMITED' | 'ZAPMAIL_UNAVAILABLE' | 'ZAPMAIL_REFUSED'
> = {
  wallet_low: 'ZAPMAIL_WALLET_LOW',
  rate_limited: 'PROVIDER_RATE_LIMITED',
  unavailable: 'ZAPMAIL_UNAVAILABLE',
  refused: 'ZAPMAIL_REFUSED',
};

type Call = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  /** Google and Microsoft items live behind this header on mailbox endpoints. */
  provider?: ZapmailProvider;
};

@Injectable()
export class ZapmailClient {
  private readonly logger = new Logger(ZapmailClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'ZAPMAIL_API_KEY' | 'ZAPMAIL_BASE_URL'>,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    @Inject(HTTP_FETCH) private readonly fetch: HttpFetch
  ) {}

  get configured(): boolean {
    return Boolean(this.config.ZAPMAIL_API_KEY);
  }

  /** The shop's search: the exact name's availability plus similar names, with buy and renewal prices. */
  async availableDomains(
    domainName: string,
    tlds: string[],
    who: Attribution
  ): Promise<{ exact: DomainOffer | null; similar: DomainOffer[] }> {
    const data = await this.call({
      method: 'POST',
      path: '/v2/domains/available',
      body: { domainName, ...(tlds.length ? { tlds } : {}), years: 1 },
    });
    const found = parseAvailability(data);
    await this.usage.record({
      ...who,
      provider: 'zapmail',
      op: 'zm_domain_search',
      costMicroUsd: 0,
      result: `${found.similar.length} similar`,
    });
    return found;
  }

  /**
   * Buys domains from the wallet. The caller passes the quoted cost for the ledger, and has checked the wallet
   * covers it; a reply that still asks for a payment link is refused, because nothing may wait on a human click.
   */
  async buyDomains(
    domains: { name: string; years: number }[],
    quotedMicroUsd: number,
    who: Attribution
  ): Promise<void> {
    const body = {
      domains: domains.map((d) => ({ domainName: d.name, years: d.years })),
      useWallet: true,
      enableDnsShield: false,
    };
    const data = await this.call({ method: 'POST', path: '/v2/domains/buy', body });
    const reply = parsePurchase(data);
    await this.usage.record({
      ...who,
      provider: 'zapmail',
      op: 'zm_domain_buy',
      costMicroUsd: quotedMicroUsd,
      result: `${domains.length} domains`,
    });
    if (reply.paymentLink) {
      this.logger.error({ domains: domains.map((d) => d.name) }, 'Zapmail asked for a payment link on a wallet buy');
      throw new AppError('ZAPMAIL_REFUSED', undefined, 'wallet buy answered with a payment link');
    }
  }

  /** One page of the domains we hold, optionally narrowed by name or by tag (one tag per purpose). */
  async ownedDomains(
    filter: { contains?: string; tagIds?: string[]; page?: number } = {}
  ): Promise<{ domains: OwnedDomain[]; totalPages: number }> {
    const query: Record<string, string> = {
      page: String(filter.page ?? 1),
      limit: String(ZAPMAIL_PAGE_LIMIT),
    };
    if (filter.contains) query.contains = filter.contains;
    if (filter.tagIds?.length) query.tagIds = filter.tagIds.join(',');
    return parseOwnedDomains(await this.call({ method: 'GET', path: '/v2/domains', query }));
  }

  /**
   * Creates inboxes on domains we already hold; slots come from the plan, so no money moves here. Microsoft refuses
   * a new batch while an earlier one is still being created, so the caller queues Microsoft batches one at a time.
   */
  async createMailboxes(
    provider: ZapmailProvider,
    byDomainId: Record<string, NewMailbox[]>,
    who: Attribution
  ): Promise<string[]> {
    const body = createMailboxesBody(byDomainId);
    const data = await this.call({
      method: 'POST',
      path: '/v2/mailboxes',
      query: { serviceProvider: provider },
      body,
      provider,
    });
    const ids = createdIdsSchema.parse(data);
    await this.usage.record({
      ...who,
      provider: 'zapmail',
      op: 'zm_mailbox_create',
      costMicroUsd: 0,
      result: `${ids.length} mailboxes`,
    });
    return ids;
  }

  /**
   * One page of mailboxes with their sign-in details. Zapmail re-serves a mailbox's details at most 3 times a week,
   * so the caller reads once, seals, and never asks again. Secrets here are never logged.
   */
  async mailboxes(provider: ZapmailProvider, page = 1): Promise<MailboxList> {
    const data = await this.call({
      method: 'GET',
      path: '/v2/mailboxes/list',
      query: { page: String(page), limit: String(ZAPMAIL_PAGE_LIMIT) },
      provider,
    });
    return parseMailboxList(data);
  }

  /** Points bought domains at the customer's own website; a sending domain that resolves to nothing looks fake. */
  async setForwarding(domainIds: string[], target: string, who: Attribution): Promise<void> {
    await this.call({ method: 'POST', path: '/v2/domains/forwarding', body: { domainIds, forwardTo: target } });
    await this.usage.record({
      ...who,
      provider: 'zapmail',
      op: 'zm_forwarding',
      costMicroUsd: 0,
      result: `${domainIds.length} domains`,
    });
  }

  /**
   * One mailbox by its address, found by searching its local part; null when Zapmail has none. Its sign-in details
   * come with it: the caller keeps only what it needs and never logs them.
   */
  async mailboxByAddress(address: string): Promise<ListedMailbox | null> {
    const wanted = address.toLowerCase();
    const data = await this.call({
      method: 'POST',
      path: '/v3/mailboxes/list',
      body: { contains: wanted.split('@')[0], limit: ZAPMAIL_PAGE_LIMIT },
    });
    return parseMailboxList(data).mailboxes.find((mailbox) => mailbox.email === wanted) ?? null;
  }

  /** One mailbox by its Zapmail id, with its sign-in details; null when it is gone. Never logged. */
  async mailboxById(mailboxId: string): Promise<ListedMailbox | null> {
    const data = await this.call({ method: 'POST', path: '/v3/mailboxes/list', body: { mailboxId } });
    return parseMailboxList(data).mailboxes.find((mailbox) => mailbox.id === mailboxId) ?? null;
  }

  /** The wallet in micro-USD, or null when the reply's shape is new to us; null is "unknown", never "empty". */
  async walletBalanceMicroUsd(): Promise<number | null> {
    const data = await this.call({ method: 'GET', path: '/v2/wallet/balance' });
    return parseWalletBalance(data);
  }

  /** Buys extra slots when we outgrow the plan's pool; the caller decides the quantity. */
  async buyAddonMailboxes(quantity: number, who: Attribution): Promise<void> {
    if (!Number.isInteger(quantity) || quantity < 1)
      throw new AppError('INTERNAL', undefined, `addon quantity ${quantity}`);
    const data = await this.call({
      method: 'POST',
      path: '/v2/wallet/buy-addon-mailboxes',
      query: { quantity: String(quantity) },
    });
    parsePurchase(data);
    await this.usage.record({
      ...who,
      provider: 'zapmail',
      op: 'zm_addon_buy',
      costMicroUsd: quantity * ZAPMAIL_ADDON_BOX_MICRO_USD,
      result: `${quantity} slots`,
    });
  }

  /**
   * The current 2-step sign-in code for one mailbox, shown to its owner under our brand. The code comes from the
   * supplier's stored authenticator seed; expiresIn says how many seconds the code is still valid.
   */
  async signinCode(mailboxId: string): Promise<{ code: string; expiresInS: number }> {
    const data = await this.call({
      method: 'GET',
      path: '/v2/mailboxes/authenticator-code',
      query: { mailboxId },
    });
    const parsed = data as { otp?: unknown; expiresIn?: unknown };
    if (typeof parsed?.otp !== 'string' || !/^\d{6}$/.test(parsed.otp)) {
      throw new AppError('ZAPMAIL_REFUSED', undefined, 'authenticator code reply in an unknown shape');
    }
    return { code: parsed.otp, expiresInS: Number(parsed.expiresIn) || 0 };
  }

  /** Makes a tag (one per customer) and returns its id; assigning it to domains is a second call. */
  async createTag(name: string): Promise<string> {
    const data = await this.call({ method: 'POST', path: '/v2/domains/tags', body: [{ name, tagColor: '#17784D' }] });
    const ids = (data as { tagIds?: string[] })?.tagIds;
    if (!ids?.length || typeof ids[0] !== 'string')
      throw new AppError('ZAPMAIL_REFUSED', undefined, 'tag create returned no id');
    return ids[0];
  }

  async assignTag(tagId: string, domainIds: string[]): Promise<void> {
    await this.call({ method: 'POST', path: '/v2/domains/assign-tag', body: { tagIds: [tagId], domainIds } });
  }

  /**
   * Schedules mailboxes for removal at the next renewal, or cancels that with remove=false. Zapmail has no instant
   * delete: the slot stays used until renewal, so a removal takes effect at renewal, never instantly.
   */
  async scheduleRemoval(mailboxIds: string[], remove: boolean, who: Attribution): Promise<void> {
    await this.call({ method: 'PUT', path: '/v2/mailboxes/scheduled-removal', body: { mailboxIds, remove } });
    await this.usage.record({
      ...who,
      provider: 'zapmail',
      op: 'zm_removal',
      costMicroUsd: 0,
      result: `${remove ? 'remove' : 'keep'} ${mailboxIds.length}`,
    });
  }

  private async call(call: Call): Promise<unknown> {
    const apiKey = this.config.ZAPMAIL_API_KEY;
    if (!apiKey) throw new AppError('ZAPMAIL_REFUSED', undefined, 'ZAPMAIL_API_KEY is not set');
    await this.gate.open('zapmail');

    const query = call.query ? `?${new URLSearchParams(call.query)}` : '';
    let response: Response;
    try {
      response = await this.fetch(`${this.config.ZAPMAIL_BASE_URL}${call.path}${query}`, {
        method: call.method,
        headers: {
          accept: 'application/json',
          'x-auth-zapmail': apiKey,
          ...(call.provider ? { 'x-service-provider': call.provider } : {}),
          ...(call.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: call.body !== undefined ? JSON.stringify(call.body) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        { path: call.path, reason: error instanceof Error ? error.name : 'unknown' },
        'Zapmail unreachable'
      );
      throw new AppError('ZAPMAIL_UNAVAILABLE');
    }
    // A redirect would replay the auth header to wherever it points, so it is refused rather than followed.
    if (response.status >= 300 && response.status < 400) {
      this.logger.warn({ path: call.path, status: response.status }, 'Zapmail answered with a redirect');
      throw new AppError('ZAPMAIL_REFUSED', undefined, `redirect ${response.status}`);
    }
    const json = await response.json().catch(() => null);
    const result = readEnvelope(response.status, json);
    if (result.ok) {
      // The purchase endpoints answer flat, without a data wrapper; hand the whole body on when data is absent.
      return result.data === undefined ? json : result.data;
    }
    this.logger.warn(
      { path: call.path, status: response.status, failure: result.failure, message: result.message.slice(0, 200) },
      'Zapmail refused the call'
    );
    throw new AppError(FAILURE_CODES[result.failure], undefined, result.message.slice(0, 200));
  }
}
