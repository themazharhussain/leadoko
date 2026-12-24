import { randomUUID } from 'node:crypto';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { HttpErrorFilter } from '@leadoko/application-generic/errors/http-error.filter';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

// Shared by main.ts and the end-to-end tests, so the tests run exactly the app that ships.

/** Every route, sign-in included, lives under this one address, so a breaking change can ship as /api/v2 beside it. */
export const API_PREFIX = '/api/v1';

// Addresses registered outside our apps never move: the callback Microsoft redirects to, and uptime checks.
const UNVERSIONED_PATHS = ['/mailboxes/microsoft/callback', '/mailboxes/google/callback', '/health'] as const;

/** The full path a request must use: under the version prefix, unless it is one of the fixed addresses. */
export function versionedPath(path: string): string {
  const isFixed = UNVERSIONED_PATHS.some(
    (fixed) => path === fixed || path.startsWith(`${fixed}/`) || path.startsWith(`${fixed}?`)
  );
  const isPrefixed = path === API_PREFIX || path.startsWith(`${API_PREFIX}/`);
  return isFixed || isPrefixed ? path : `${API_PREFIX}${path}`;
}

export function createApiAdapter(): FastifyAdapter {
  // We mint every request id ourselves and never accept one from the client, then return it so a customer
  // can quote it to support. The logger and the error filter both read this same id.
  // The API listens on 127.0.0.1 behind one reverse proxy, so only loopback is trusted: request.ip is the address
  // that proxy appended to x-forwarded-for. Entries the caller wrote itself are never believed, so a forged
  // header cannot buy a fresh rate-limit bucket. Every rate limit reads request.ip, never the header.
  const adapter = new FastifyAdapter({
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    trustProxy: ['127.0.0.1', '::1'],
  });
  adapter.getInstance().addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  return adapter;
}

export function configureApi(app: NestFastifyApplication, config: AppConfig): void {
  app.setGlobalPrefix(API_PREFIX, {
    exclude: UNVERSIONED_PATHS.flatMap((path) => [path.slice(1), `${path.slice(1)}/{*splat}`]),
  });
  // Every method the API uses, but only from our own app's addresses (CORS_ORIGINS); the CSRF check below still applies.
  app.enableCors({
    origin: config.CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  // The session is a cookie, so a page on another site could otherwise make the browser call us as the customer.
  app.enableCsrfProtection({ trustedOrigins: config.CORS_ORIGINS });
  app.useSecurityHeaders();
  app.useGlobalFilters(new HttpErrorFilter());
}
