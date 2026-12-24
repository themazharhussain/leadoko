import { type DynamicModule, RequestMethod } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import pino from 'pino';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { expectedErrorOf } from '../errors/http-error.filter.js';

// Removed from every log line before it is written. A secret that reaches a log is a leaked secret.
// Fields that hold a credential, wherever they sit up to three levels down (a logged error
// carries its request options and mail settings that deep).
const SECRET_FIELDS = [
  'password',
  'pass',
  'appPassword',
  'smtpPassword',
  'accessToken',
  'refreshToken',
  'idToken',
  'secret',
  'clientSecret',
  'token',
  'apiKey',
  'providerKey',
  'plaintext',
  'privateKey',
  'authorization',
  'cookie',
  'sealed',
];
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...SECRET_FIELDS.flatMap((field) => [`*.${field}`, `*.*.${field}`, `*.*.*.${field}`]),
];

// Nest's own start-up chatter: one line per module and route on every boot, never useful when reading logs.
const STARTUP_NOISE = new Set(['InstanceLoader', 'RoutesResolver', 'RouterExplorer', 'NestFactory']);
const INFO_LEVEL = 30;
const SERVER_ERROR = 500;
const SYNTHETIC_STATUS_ERROR = /^failed with status code \d+$/;

// Uptime checks call this every minute; logging each call would bury real requests.
const UNLOGGED_PATHS = new Set(['/health']);

export function createLoggerModule(app: 'api' | 'engine'): DynamicModule {
  return LoggerModule.forRootAsync({
    inject: [APP_CONFIG],
    useFactory: (config: AppConfig) => ({
      // nestjs-pino's default route pattern `{/*splat}` matches nothing on NestJS 12 with Fastify, so no request
      // was ever logged. `{*splat}` matches every route.
      forRoutes: [{ path: '{*splat}', method: RequestMethod.ALL }],
      pinoHttp: {
        level: config.LOG_LEVEL,
        // Only the engine has a node id: it says which engine holds a lease or the scheduler lock.
        base: app === 'engine' ? { app, node: config.ENGINE_NODE_ID } : { app },
        redact: { paths: REDACT_PATHS, censor: '[redacted]' },
        hooks: {
          logMethod(args, method, level) {
            const context = (args[0] as { context?: unknown } | undefined)?.context;
            if (level <= INFO_LEVEL && typeof context === 'string' && STARTUP_NOISE.has(context)) return;
            method.apply(this, args);
          },
        },
        // The request id comes from Fastify (apps/api/src/main.ts), so logs and error replies share one id.
        // Middleware sees a rewritten req.url under Fastify; originalUrl is the path the client asked for.
        autoLogging: {
          ignore: (req) => UNLOGGED_PATHS.has(pathOf((req as { originalUrl?: string }).originalUrl ?? req.url)),
        },
        customSuccessMessage: (req, res, ms) =>
          `${req.method} ${pathOf(req.url)} ${res.statusCode} ${Math.round(ms)}ms`,
        // One of our own errors (a switch that is off, a limit reached) is a warning naming its code and cause; only
        // a crash is an error. The crash's own stack is logged by HttpErrorFilter as "Unexpected error".
        customLogLevel: (_req, res, error) => {
          if (expectedErrorOf(res)) return 'warn';
          return error || res.statusCode >= SERVER_ERROR ? 'error' : 'info';
        },
        customErrorMessage: (req, res, error) => {
          const expected = expectedErrorOf(res);
          const line = `${req.method} ${pathOf(req.url)} ${res.statusCode}`;
          if (!expected) return `${line} ${error.message}`;
          return expected.detail ? `${line} ${expected.code} (${expected.detail})` : `${line} ${expected.code}`;
        },
        // A request line holds who and what, not every header: short lines, and nothing sensitive by default.
        serializers: {
          req: (req: { id?: unknown; method?: string; url?: string }) => ({
            id: req.id,
            method: req.method,
            url: pathOf(req.url),
          }),
          res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
          // pino-http invents "failed with status code N" for any 5xx: a stack of its own code that says nothing.
          err: (err: Error) => (SYNTHETIC_STATUS_ERROR.test(err.message) ? undefined : pino.stdSerializers.err(err)),
        },
        transport: transportFor(config),
      },
    }),
  });
}

/**
 * Locally: one short readable line per log. Everywhere else: one JSON line per log on stdout (PM2's log files), for
 * searching. With a Better Stack source set, every line also ships there, on top of the local form, so the machine's
 * own logs stay complete when Better Stack is down or dropped.
 */
function transportFor(config: AppConfig): pino.TransportMultiOptions | pino.TransportSingleOptions | undefined {
  const local = config.APP_ENV === 'local' ? PRETTY_ONE_LINE : STDOUT_JSON;
  if (!config.BETTERSTACK_SOURCE_TOKEN || !config.BETTERSTACK_INGESTING_HOST) {
    return config.APP_ENV === 'local' ? PRETTY_ONE_LINE : undefined;
  }
  const betterStack = {
    target: '@logtail/pino',
    options: {
      sourceToken: config.BETTERSTACK_SOURCE_TOKEN,
      options: { endpoint: `https://${config.BETTERSTACK_INGESTING_HOST}` },
    },
  };
  return { targets: [betterStack, local] };
}

// Without a transport pino writes JSON to stdout itself; inside `targets` that default is gone, so it is named here.
const STDOUT_JSON = { target: 'pino/file', options: { destination: 1 } };

const PRETTY_ONE_LINE = {
  target: 'pino-pretty',
  options: {
    singleLine: true,
    translateTime: 'HH:MM:ss',
    ignore: 'pid,hostname,app,node,context,req,res,responseTime',
    messageFormat: '{if context}{context}: {end}{msg}',
  },
};

/** The path without its query string: sign-in links carry their one-time token in the query. */
function pathOf(url: string | undefined): string {
  return (url ?? '').split('?')[0] ?? '';
}
