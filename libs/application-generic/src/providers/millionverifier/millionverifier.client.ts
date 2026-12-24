import { DB, type Db } from '@leadoko/dal/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppError } from '../../errors/error-codes.js';
import { ProviderKeyStore } from '../../provider-keys/provider-key-store.js';
import { VERIFY_MICRO_USD } from '../../usage/costs.js';
import { UsageService } from '../../usage/usage.service.js';
import type { Attribution } from '../attribution.js';
import { HTTP_FETCH, type HttpFetch } from '../http-fetch.js';
import { PROVIDER_TIMEOUT_MS, VERIFY_CACHE_MS, VERIFY_SERVER_TIMEOUT_SECONDS } from '../limits.js';
import { PaidCallGate } from '../paid-call-gate.js';
import type { Verification } from '../shared/person.schema.js';
import { MILLIONVERIFIER_BASE_URL, parseVerifyReply, verifyQuery } from './millionverifier-api.js';

// The only code that calls MillionVerifier (CLAUDE.md, Paid Providers), always with the workspace's own key. A result
// is kept for that workspace for 90 days (email_checks), so it never pays to check the same address twice in that
// time; another workspace's answer is never reused, because each answer was paid with its owner's key. Every call
// writes a usage_ledger row.

@Injectable()
export class MillionVerifierClient {
  private readonly logger = new Logger(MillionVerifierClient.name);

  constructor(
    private readonly keys: ProviderKeyStore,
    private readonly gate: PaidCallGate,
    private readonly usage: UsageService,
    @Inject(HTTP_FETCH) private readonly fetch: HttpFetch,
    @Inject(DB) private readonly db: Db
  ) {}

  /**
   * Whether an address really exists: the stored result when checked within 90 days, otherwise one paid check.
   * `unknown` is never stored, so the address is checked again next time (docs/leads.md).
   */
  async verify(email: string, who: Attribution, now = new Date()): Promise<Verification> {
    const { workspaceId } = who;
    const known = await this.db.emailCheck.findFirst({ where: { workspaceId, email } });
    if (known && now.getTime() - known.checkedAt.getTime() < VERIFY_CACHE_MS) {
      const result = known.result as Verification;
      await this.usage.record({
        ...who,
        provider: 'millionverifier',
        op: 'verify',
        costMicroUsd: 0,
        cached: true,
        result,
      });
      return result;
    }

    const apiKey = await this.keys.require(workspaceId, 'millionverifier');
    await this.gate.open('millionverifier', workspaceId);
    const reply = parseVerifyReply(await this.call(`/?${verifyQuery(apiKey, email, VERIFY_SERVER_TIMEOUT_SECONDS)}`));
    await this.usage.record({
      ...who,
      provider: 'millionverifier',
      op: 'verify',
      costMicroUsd: reply.failed ? 0 : VERIFY_MICRO_USD,
      result: reply.failed ? 'failed' : reply.verification,
    });
    if (reply.problem === 'key_invalid') throw new AppError('PROVIDER_KEY_INVALID');
    if (reply.problem === 'no_credits') throw new AppError('MILLIONVERIFIER_NO_CREDITS');
    if (reply.failed) throw new AppError('VERIFIER_UNAVAILABLE');
    if (reply.verification !== 'unknown') {
      await this.db.emailCheck.upsert({
        where: { workspaceId_email: { workspaceId, email }, workspaceId },
        create: { workspaceId, email, result: reply.verification, checkedAt: now },
        update: { result: reply.verification, checkedAt: now },
      });
    }
    return reply.verification;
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
    if (response.status === 401 || response.status === 403) throw new AppError('PROVIDER_KEY_INVALID');
    throw new AppError('VERIFIER_UNAVAILABLE');
  }
}
