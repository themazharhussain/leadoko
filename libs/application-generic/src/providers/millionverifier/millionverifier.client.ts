import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { AppError } from '../../errors/error-codes.js';
import { VERIFY_MICRO_USD } from '../../usage/costs.js';
import { UsageService } from '../../usage/usage.service.js';
import type { Attribution } from '../attribution.js';
import { HTTP_FETCH, type HttpFetch } from '../http-fetch.js';
import { PROVIDER_TIMEOUT_MS, VERIFY_CACHE_MS, VERIFY_SERVER_TIMEOUT_SECONDS } from '../limits.js';
import { PaidCallGate } from '../paid-call-gate.js';
import type { Verification } from '../shared/person.schema.js';
import { MILLIONVERIFIER_BASE_URL, parseCreditsReply, parseVerifyReply, verifyQuery } from './millionverifier-api.js';

// The only code that calls MillionVerifier (CLAUDE.md, Paid Providers). A result is kept on the shared person for
// 90 days, so the same address is never checked twice in that time; every call writes a usage_ledger row.

@Injectable()
export class MillionVerifierClient {
  private readonly logger = new Logger(MillionVerifierClient.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<AppConfig, 'MILLIONVERIFIER_API_KEY'>,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    @Inject(HTTP_FETCH) private readonly fetch: HttpFetch,
    @Inject(DB) private readonly db: Db
  ) {}

  get configured(): boolean {
    return Boolean(this.config.MILLIONVERIFIER_API_KEY);
  }

  /**
   * Whether an address really exists: the stored result when checked within 90 days, otherwise one paid check.
   * `unknown` is never stored, so the address is checked again next time (outreach.md §10).
   */
  async verify(email: string, who: Attribution, now = new Date()): Promise<Verification> {
    const known = await this.db.person.findUnique({ where: { email }, select: { verify: true } });
    const fresh = known?.verify && now.getTime() - known.verify.checkedAt.getTime() < VERIFY_CACHE_MS;
    if (fresh && known.verify) {
      await this.usage.record({
        ...who,
        provider: 'millionverifier',
        op: 'verify',
        costMicroUsd: 0,
        cached: true,
        result: known.verify.result,
      });
      return known.verify.result;
    }

    await this.gate.open('millionverifier');
    const reply = parseVerifyReply(
      await this.call(`/?${verifyQuery(this.apiKey(), email, VERIFY_SERVER_TIMEOUT_SECONDS)}`)
    );
    await this.usage.record({
      ...who,
      provider: 'millionverifier',
      op: 'verify',
      costMicroUsd: reply.failed ? 0 : VERIFY_MICRO_USD,
      result: reply.failed ? 'failed' : reply.verification,
    });
    if (reply.failed) throw new AppError('VERIFIER_UNAVAILABLE');
    if (reply.verification !== 'unknown') {
      await this.db.person.updateMany({
        where: { email },
        data: { verify: { result: reply.verification, checkedAt: now } },
      });
    }
    return reply.verification;
  }

  /** Our remaining checks, for the low-balance alert (outreach.md §8). Free, so no ledger row. */
  async credits(): Promise<number> {
    await this.gate.open('millionverifier');
    return parseCreditsReply(await this.call(`/credits?${new URLSearchParams({ api: this.apiKey() })}`));
  }

  private apiKey(): string {
    const apiKey = this.config.MILLIONVERIFIER_API_KEY;
    if (!apiKey) throw new AppError('PAID_CALLS_OFF', undefined, 'MILLIONVERIFIER_API_KEY is not set');
    return apiKey;
  }

  private async call(pathAndQuery: string): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetch(`${MILLIONVERIFIER_BASE_URL}${pathAndQuery}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn({ reason: error instanceof Error ? error.name : 'unknown' }, 'MillionVerifier unreachable');
      throw new AppError('VERIFIER_UNAVAILABLE');
    }
    const json = await response.json().catch(() => null);
    if (response.ok && json) return json;
    this.logger.warn({ status: response.status }, 'MillionVerifier refused the call');
    throw new AppError('VERIFIER_UNAVAILABLE');
  }
}
