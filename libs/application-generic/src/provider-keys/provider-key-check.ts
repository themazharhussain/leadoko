import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from '../errors/error-codes.js';
import { HTTP_FETCH, type HttpFetch } from '../providers/http-fetch.js';
import { HUNTER_BASE_URL } from '../providers/hunter/hunter-api.js';
import { MILLIONVERIFIER_BASE_URL, problemFrom } from '../providers/millionverifier/millionverifier-api.js';
import type { KeyProvider } from './provider-keys.js';

// One free call per provider, only to learn whether a pasted key is accepted. The provider's own words are never
// passed on: the outcome is "accepted", PROVIDER_KEY_INVALID or PROVIDER_KEY_CHECK_UNAVAILABLE.

const CHECK_TIMEOUT_MS = 10_000;
const ANTHROPIC_MODELS_URL = 'https://api.anthropic.com/v1/models?limit=1';
const ANTHROPIC_VERSION = '2023-06-01';
const REFUSED_STATUSES = new Set([401, 403]);

type Verdict = 'accepted' | 'rejected' | 'unavailable';

const millionverifierCreditsReply = z.object({ credits: z.number().nullish(), error: z.string().nullish() });

@Injectable()
export class ProviderKeyCheck {
  private readonly logger = new Logger(ProviderKeyCheck.name);

  constructor(@Inject(HTTP_FETCH) private readonly fetch: HttpFetch) {}

  /** Throws a typed error unless the provider accepts the key. */
  async verify(provider: KeyProvider, apiKey: string): Promise<void> {
    const verdict = await this.ask(provider, apiKey);
    if (verdict === 'rejected') throw new AppError('PROVIDER_KEY_INVALID');
    if (verdict === 'unavailable') throw new AppError('PROVIDER_KEY_CHECK_UNAVAILABLE');
  }

  private async ask(provider: KeyProvider, apiKey: string): Promise<Verdict> {
    try {
      if (provider === 'hunter') {
        const response = await this.get(`${HUNTER_BASE_URL}/account`, { 'x-api-key': apiKey });
        return fromStatus(response.status);
      }
      if (provider === 'anthropic') {
        const response = await this.get(ANTHROPIC_MODELS_URL, {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
        });
        return fromStatus(response.status);
      }
      return await this.askMillionVerifier(apiKey);
    } catch (error) {
      // Only the kind of failure is logged: a message from a failed request can carry the address it called.
      this.logger.warn({ provider, reason: error instanceof Error ? error.name : 'unknown' }, 'Key check failed');
      return 'unavailable';
    }
  }

  private async askMillionVerifier(apiKey: string): Promise<Verdict> {
    const response = await this.get(`${MILLIONVERIFIER_BASE_URL}/credits?${new URLSearchParams({ api: apiKey })}`, {});
    if (REFUSED_STATUSES.has(response.status)) return 'rejected';
    if (!response.ok) return 'unavailable';
    const reply = millionverifierCreditsReply.safeParse(await response.json().catch(() => null));
    if (!reply.success) return 'unavailable';
    if (typeof reply.data.credits === 'number' && !reply.data.error) return 'accepted';
    // An unknown key is refused; anything else MillionVerifier reports (IP blocked, internal error) is not the key's fault.
    return reply.data.error && problemFrom(reply.data.error) === 'key_invalid' ? 'rejected' : 'unavailable';
  }

  private get(url: string, headers: Record<string, string>): Promise<Response> {
    return this.fetch(url, {
      headers: { accept: 'application/json', ...headers },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
  }
}

function fromStatus(status: number): Verdict {
  if (status >= 200 && status < 300) return 'accepted';
  return REFUSED_STATUSES.has(status) ? 'rejected' : 'unavailable';
}
