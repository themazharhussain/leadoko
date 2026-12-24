import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import type { Auth } from '@leadoko/application-generic/auth/auth';
import { AUTH } from '@leadoko/application-generic/auth/auth.tokens';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { setupApiDocs } from '@leadoko/application-generic/http/api-docs';
import { runStartup } from '@leadoko/application-generic/logger/startup';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import { ApiModule } from './api.module.js';
import { configureApi, createApiAdapter } from './app-setup.js';

// Only reachable from this machine; in production a reverse proxy in front forwards to it.
const LISTEN_HOST = '127.0.0.1';

await runStartup('api', async () => {
  // abortOnError off: a startup failure is thrown to runStartup, which explains it, instead of Nest exiting
  // while its held-back logs are never printed.
  const app = await NestFactory.create<NestFastifyApplication>(ApiModule, createApiAdapter(), {
    bufferLogs: true,
    abortOnError: false,
    // Stripe's webhook signature is checked on the exact bytes it sent (libs/application-generic/src/billing/stripe-webhook.controller.ts).
    rawBody: true,
  });
  app.useLogger(app.get(Logger));

  const config = app.get<AppConfig>(APP_CONFIG);
  configureApi(app, config);
  app.enableShutdownHooks();
  const hasDocs = await setupApiDocs(app, app.get<Auth>(AUTH), config);

  await app.listen(config.API_PORT, LISTEN_HOST);
  const url = `http://${LISTEN_HOST}:${config.API_PORT}`;
  return `API ready on ${url}${hasDocs ? `, docs on ${url}/${config.SWAGGER_PATH}` : ''}`;
});
