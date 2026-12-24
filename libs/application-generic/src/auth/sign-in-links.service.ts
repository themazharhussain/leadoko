import { type BeforeApplicationShutdown, Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { VALKEY } from '../queues/valkey.module.js';
import type { Auth } from './auth.js';
import { AUTH } from './auth.tokens.js';
import { chooseLinkEmail, LINK_EMAIL_METADATA_KEY, type LinkIntent } from './link-email.js';
import { countLinkRequest, minutesToWait } from './link-rate-limit.js';

// Pages on the web app the emails and links send people to.
const SIGN_IN_PATH = '/login';
const ADMIN_PATH = '/admin';

/** One request from the sign-in or sign-up page. `email` is already trimmed and lower-cased. */
export type LinkRequest = { intent: LinkIntent; email: string; name?: string; callbackURL: string };

/**
 * Answers the sign-in and sign-up pages (docs/security.md). Past the rate limit, the caller gets the same reply
 * whatever happens next: the account lookup and the email run after the reply, so neither its content nor its timing
 * says whether an address has an account.
 */
@Injectable()
export class SignInLinksService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(SignInLinksService.name);
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(VALKEY) private readonly valkey: Redis,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {
    // Staff sign-in links point at the admin dashboard, so the api refuses to start without its address.
    if (!config.ADMIN_URL) throw new Error('Invalid configuration:\n  ADMIN_URL: is required by the api');
    this.adminBaseUrl = config.ADMIN_URL.replace(/\/+$/, '');
  }

  private readonly adminBaseUrl: string;

  async request(link: LinkRequest, headers: Headers, ip: string | null, requestId: string): Promise<void> {
    // Checked before the reply because it depends only on what the caller sent, never on whether the account exists.
    if (!(await this.isTrustedCallback(link.callbackURL))) throw new AppError('INVALID_CALLBACK_URL');

    // `ip` is the address our own proxy saw (trustProxy in app-setup), never a header the caller wrote, so a forged
    // x-forwarded-for cannot buy a fresh bucket. The limit counts every request, account or not, so saying it was
    // hit tells the caller only how often they asked, never whether an address has an account.
    const limited = await countLinkRequest(this.valkey, link.email, ip);
    if (limited) {
      this.logger.warn({ requestId, intent: link.intent, limitedBy: limited.limitedBy }, 'Too many sign-in links');
      throw new AppError('SIGN_IN_LINKS_LIMITED', tooManyLinksMessage(minutesToWait(limited.retryAfterSeconds)));
    }

    const work: Promise<void> = this.deliver(link, headers)
      .catch((error: unknown) => {
        this.logger.error({ err: error, requestId, intent: link.intent }, 'Could not send the sign-in email');
      })
      .finally(() => this.inFlight.delete(work));
    this.inFlight.add(work);
  }

  /** Resolves once every email already asked for has been sent or given up on. */
  async whenSent(): Promise<void> {
    await Promise.allSettled([...this.inFlight]);
  }

  // Runs before Valkey and the database close, so a deploy never drops a sign-in email that was already promised.
  async beforeApplicationShutdown(): Promise<void> {
    await this.whenSent();
  }

  private async deliver(link: LinkRequest, headers: Headers): Promise<void> {
    const account = await this.findAccount(link.email);
    const choice = chooseLinkEmail(link.intent, account !== null);
    // Signing in without an account sends nothing, so nobody can use this form to email strangers.
    if (choice === 'none') return;

    // Better Auth mints and checks the token. The name is only passed for a new account, so an existing one is
    // never renamed by someone who typed a different name on the sign-up page.
    const isNewAccount = link.intent === 'sign-up' && choice === 'sign-in-link';
    await this.auth.api.signInMagicLink({
      headers,
      body: {
        email: link.email,
        // Staff land on the admin dashboard; the page asked for is a customer one (docs/security.md).
        callbackURL:
          account?.role === 'super_admin'
            ? this.adminUrl()
            : isNewAccount
              ? link.callbackURL
              : withoutWelcome(link.callbackURL),
        // An expired, used or broken link lands on the sign-in page with Better Auth's error code, which says why.
        errorCallbackURL: this.signInUrl(),
        name: isNewAccount ? link.name : undefined,
        metadata: { [LINK_EMAIL_METADATA_KEY]: choice },
      },
    });
  }

  private async findAccount(email: string): Promise<{ role?: unknown } | null> {
    const context = await this.auth.$context;
    const found = await context.internalAdapter.findUserByEmail(email);
    return found ? (found.user as { role?: unknown }) : null;
  }

  // Better Auth's own check for its routes: our app's addresses (CORS_ORIGINS) or a path on them.
  private async isTrustedCallback(callbackURL: string): Promise<boolean> {
    const context = await this.auth.$context;
    return context.isTrustedOrigin(callbackURL, { allowRelativePaths: true });
  }

  private adminUrl(): string {
    return `${this.adminBaseUrl}${ADMIN_PATH}`;
  }

  private signInUrl(): string {
    return `${this.config.CUSTOMER_URL.replace(/\/+$/, '')}${SIGN_IN_PATH}`;
  }
}

function tooManyLinksMessage(minutes: number): string {
  return `Too many links asked for. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

// The sign-up page asks to land on the welcome state (?welcome=1), which is only for a brand-new account. Someone
// who already has one lands on the normal page instead.
function withoutWelcome(callbackURL: string): string {
  const isRelative = callbackURL.startsWith('/');
  const url = new URL(callbackURL, 'http://relative.invalid');
  url.searchParams.delete('welcome');
  return isRelative ? `${url.pathname}${url.search}${url.hash}` : url.toString();
}
