import { z } from 'zod';

// Each later module adds its own variables here when it is built, so a missing key fails at boot, not mid-send.

const AES_KEY_BYTES = 32;

const flag = z.enum(['true', 'false']).transform((value) => value === 'true');

const commaList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
);

// Kept as typed, empty entries included, so the origin check below can refuse "a,,b" instead of quietly dropping it.
const originList = z.string().transform((value) => value.split(',').map((item) => item.trim()));

const MIN_SECRET_CHARS = 32;

export const EMAIL_PROVIDERS = ['log', 'resend', 'sendgrid'] as const;
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];

const aesKey = z.string().refine((value) => Buffer.from(value, 'base64').length === AES_KEY_BYTES, {
  message: `must be exactly ${AES_KEY_BYTES} bytes, base64 encoded (openssl rand -base64 32)`,
});

// A generated secret uses a wide mix of characters; "aaaa…" or "abababab…" padded to length is a placeholder.
const MIN_DISTINCT_SECRET_CHARS = 10;

const secret = z
  .string()
  .min(MIN_SECRET_CHARS, `must be at least ${MIN_SECRET_CHARS} characters (openssl rand -base64 32)`)
  .refine((value) => new Set(value).size >= MIN_DISTINCT_SECRET_CHARS, {
    message: 'looks like a placeholder; generate one with openssl rand -base64 32',
  });

// An empty line in .env means "not set", not an empty value.
const optionalText = z
  .string()
  .trim()
  .transform((value) => value || undefined)
  .optional();

const optionalUrl = optionalText.pipe(z.url().optional());

// Left out, these follow the addresses they always match, so the engine's settings need not repeat them.
function withDerivedDefaults(env: unknown): unknown {
  if (typeof env !== 'object' || env === null) return env;
  const values = env as Record<string, string | undefined>;
  const isSet = (key: string) => Boolean(values[key]?.trim());
  const webAddresses = ['WEB_URL', 'CUSTOMER_URL', 'ADMIN_URL'].filter(isSet).map((key) => values[key]?.trim());
  return {
    ...values,
    BETTER_AUTH_URL: isSet('BETTER_AUTH_URL') ? values.BETTER_AUTH_URL : values.API_URL,
    CORS_ORIGINS: isSet('CORS_ORIGINS') ? values.CORS_ORIGINS : webAddresses.join(','),
  };
}

const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']),
    APP_ENV: z.enum(['local', 'dev', 'production']),
    API_PORT: z.coerce.number().int().positive().default(3003),
    // The engine's own health check, answered on this machine only (apps/worker/src/health-server.ts).
    WORKER_PORT: z.coerce.number().int().positive().default(3004),
    API_URL: z.url(),
    // The three web apps: the public website, the customer dashboard and the admin dashboard.
    WEB_URL: z.url(),
    CUSTOMER_URL: z.url(),
    // Only the api reads it (staff sign-in links), so the engine's settings leave it out; the api refuses to start without it.
    ADMIN_URL: optionalUrl,
    CORS_ORIGINS: originList,
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']),
    // Both set: every log line is also shipped to Better Stack (libs/application-generic/src/logger). Left empty: logs stay on the machine.
    BETTERSTACK_SOURCE_TOKEN: optionalText,
    BETTERSTACK_INGESTING_HOST: optionalText,
    // API docs page (Swagger). Off unless switched on; never allowed in production (refused below).
    SWAGGER_ENABLED: flag.default(false),
    SWAGGER_PATH: z
      .string()
      .regex(/^[a-z0-9-]+$/, 'must be one path segment, e.g. docs')
      .default('docs'),

    // Only the engine reads it; left out, an engine runs every part.
    ENGINE_ROLES: commaList.default(['scheduler', 'sender', 'worker']),
    ENGINE_NODE_ID: z.string().min(1),
    PAID_CALLS_DISABLED: flag,
    SENDING_DISABLED: flag,

    // PostgreSQL, through the pg driver (libs/dal/src/db.ts).
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// URL'),
    VALKEY_URL: z.string().startsWith('redis'),

    MAILBOX_ENCRYPTION_KEY: aesKey,
    // Signs unsubscribe and open-pixel tickets (libs/application-generic/src/campaigns/*-ticket.ts); never reused for sign-in.
    LINK_SIGNING_SECRET: secret,
    // Where open pixels point (libs/application-generic/src/campaigns/open-tracking.service.ts); API_URL/api/v1/t when left out.
    TRACKING_BASE_URL: optionalUrl,

    BETTER_AUTH_SECRET: secret,
    BETTER_AUTH_URL: z.url(),
    // Production only (e.g. example.com), so the sign-in cookie set by the api is sent to the app subdomain too.
    AUTH_COOKIE_DOMAIN: optionalText,

    // Which service sends our own emails. Switching provider is this one line; both keys can stay set.
    SYSTEM_EMAIL_PROVIDER: z.enum(EMAIL_PROVIDERS).default('log'),
    SYSTEM_EMAIL_FROM: z.string().min(3),
    // Every email says "just reply", so replies go to a real inbox, never back to the no-reply sender.
    SYSTEM_EMAIL_REPLY_TO: z.email().default('help@example.com'),
    RESEND_API_KEY: optionalText,
    SENDGRID_API_KEY: optionalText,

    // Mailbox connection (docs/sending.md). Each method switches on only when all of its settings are set.
    MICROSOFT_CLIENT_ID: optionalText,
    MICROSOFT_CLIENT_SECRET: optionalText,
    MICROSOFT_TENANT: z.string().default('common'),
    MICROSOFT_REDIRECT_URI: optionalText,
    GOOGLE_DELEGATION_CLIENT_ID: optionalText,
    GOOGLE_DELEGATION_KEY_FILE: optionalText,
    // "Sign in with Google" for the domain's admin, the easy proof for a whole-company connect.
    GOOGLE_SIGNIN_CLIENT_ID: optionalText,
    GOOGLE_SIGNIN_CLIENT_SECRET: optionalText,
    GOOGLE_SIGNIN_REDIRECT_URI: optionalText,

    // The provider keys (Hunter, Anthropic, MillionVerifier) are each workspace's own, stored sealed per workspace
    // (libs/application-generic/src/provider-keys); none is a setting here.
    // Both default to Haiku, the cheapest model, because each workspace pays for its own Anthropic key. Smart: work
    // that needs judgement (planning a brief, scoring companies, picking people, the campaign draft). Fast: short
    // answers (writing help, reply labels, naming a bounce's cause). Either can be set to a stronger model.
    AI_MODEL_SMART: z.string().trim().min(1).default('claude-haiku-5-5'),
    AI_MODEL_FAST: z.string().trim().min(1).default('claude-haiku-5-5'),
    // A bounce the word lists cannot place is asked of Claude (docs/sending.md, Bounce cause). Off unless set: it
    // spends the workspace's own money. Also off with PAID_CALLS_DISABLED=true or when the workspace has no Anthropic
    // key; the word-list cause then stands.
    BOUNCE_AI: flag.default(false),
    // Each reply to a campaign email is labelled by Claude (docs/sending.md, Labels). Off unless set: it spends the
    // workspace's own money. Also off with PAID_CALLS_DISABLED=true or when the workspace has no Anthropic key;
    // opt-outs are still labelled by the word list.
    REPLY_AI: flag.default(false),

    // Lead finding (docs/leads.md). PAID_CALLS_DISABLED=true stops every call made with a workspace's keys.
    // Hunter's free Discover only: Domain Search (1 credit per company) is refused, cached people still count.
    HUNTER_CREDITS_DISABLED: flag.default(false),

    // Local development only: reach mail servers on this machine, accept their self-made certificate. Ignored in production (libs/application-generic/src/mailboxes/imap/mail-host-rules.ts).
    MAIL_ALLOW_PRIVATE_HOSTS: flag.default(false),
    MAIL_TLS_INSECURE: flag.default(false),

    // Our own test inboxes, the only recipients the dev test-send tool will email (docs/sending.md, Test send).
    TEST_RECIPIENTS: commaList.default([]),

    // The Monday summary email to each workspace's owners and admins (docs/sending.md). On unless set to false.
    WEEKLY_SUMMARY_EMAIL: flag.default(true),
  })
  .superRefine((config, context) => {
    // One leaked secret must not open both doors: a sign-in session and a signed link are different promises.
    if (config.LINK_SIGNING_SECRET === config.BETTER_AUTH_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['LINK_SIGNING_SECRET'],
        message: 'must differ from BETTER_AUTH_SECRET',
      });
    }
    checkCorsOrigins(context, config);
    checkPublicUrlsAreHttps(context, config);
  })
  .superRefine((config, context) => {
    // A public map of every route helps attackers more than customers.
    if (config.SWAGGER_ENABLED && config.APP_ENV === 'production') {
      context.addIssue({ code: 'custom', path: ['SWAGGER_ENABLED'], message: 'cannot be true in production' });
    }
    // The local mail sandbox settings loosen the checks that keep mail connections off our own network.
    if (config.APP_ENV !== 'local') {
      for (const key of ['MAIL_ALLOW_PRIVATE_HOSTS', 'MAIL_TLS_INSECURE'] as const) {
        if (config[key])
          context.addIssue({ code: 'custom', path: [key], message: 'can only be true when APP_ENV is local' });
      }
    }
    // Half a method is a typo waiting to surface on a customer's first connect, so refuse it at boot.
    requireAllOrNone(context, config, ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_REDIRECT_URI']);
    requireAllOrNone(context, config, ['GOOGLE_DELEGATION_CLIENT_ID', 'GOOGLE_DELEGATION_KEY_FILE']);
    requireAllOrNone(context, config, [
      'GOOGLE_SIGNIN_CLIENT_ID',
      'GOOGLE_SIGNIN_CLIENT_SECRET',
      'GOOGLE_SIGNIN_REDIRECT_URI',
    ]);
  })
  .superRefine((config, context) => {
    const provider = config.SYSTEM_EMAIL_PROVIDER;
    // "log" writes emails, sign-in links included, to the log: fine on a laptop, never in production.
    if (provider === 'log' && config.APP_ENV === 'production') {
      context.addIssue({ code: 'custom', path: ['SYSTEM_EMAIL_PROVIDER'], message: 'cannot be "log" in production' });
    }
    if (provider === 'resend' && !config.RESEND_API_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'is required when the provider is resend',
      });
    }
    if (provider === 'sendgrid' && !config.SENDGRID_API_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['SENDGRID_API_KEY'],
        message: 'is required when the provider is sendgrid',
      });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

// Every listed origin may make credentialed calls, so each must be one exact site: no wildcard, no blank entry, and
// only https once the app is on a server (a laptop may use http://localhost).
function checkCorsOrigins(
  context: z.RefinementCtx,
  config: { CORS_ORIGINS: string[]; APP_ENV: 'local' | 'dev' | 'production' }
): void {
  const refuse = (message: string) => context.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message });
  if (config.CORS_ORIGINS.some((origin) => origin === '')) refuse('must not contain an empty entry');
  if (config.CORS_ORIGINS.some((origin) => origin.includes('*'))) refuse('must not contain a wildcard');
  if (config.APP_ENV !== 'local' && config.CORS_ORIGINS.some((origin) => origin && !isHttpsOrThisMachine(origin))) {
    refuse('must use https outside local');
  }
}

// Sign-in links, cookies and provider redirects all follow these addresses, so on a server each is https.
function checkPublicUrlsAreHttps(
  context: z.RefinementCtx,
  config: Record<'API_URL' | 'WEB_URL' | 'CUSTOMER_URL' | 'BETTER_AUTH_URL', string> & {
    ADMIN_URL?: string;
    APP_ENV: string;
  }
): void {
  if (config.APP_ENV === 'local') return;
  for (const key of ['API_URL', 'WEB_URL', 'CUSTOMER_URL', 'ADMIN_URL', 'BETTER_AUTH_URL'] as const) {
    const url = config[key];
    if (url !== undefined && !isHttpsOrThisMachine(url)) {
      context.addIssue({ code: 'custom', path: [key], message: 'must use https outside local' });
    }
  }
}

// Plain http stays safe only when it never leaves this machine, as on a laptop running APP_ENV=dev (docs/deploy.md).
const THIS_MACHINE = new Set(['localhost', '127.0.0.1', '[::1]']);

function isHttpsOrThisMachine(url: string): boolean {
  if (url.startsWith('https://')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' && THIS_MACHINE.has(parsed.hostname);
  } catch {
    return false;
  }
}

function requireAllOrNone(context: z.RefinementCtx, config: Record<string, unknown>, keys: string[]): void {
  const set = keys.filter((key) => Boolean(config[key]));
  if (set.length === 0 || set.length === keys.length) return;
  for (const key of keys.filter((key) => !config[key])) {
    context.addIssue({ code: 'custom', path: [key], message: `is required when ${set.join(', ')} is set` });
  }
}

/** Reads and checks the environment once at startup; throws a readable list of every problem. */
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const result = configSchema.safeParse(withDerivedDefaults(env));
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
}
