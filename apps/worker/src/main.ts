import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { runStartup } from '@leadoko/application-generic/logger/startup';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { EngineModule } from './engine.module.js';
import { startHealthServer } from './health-server.js';

await runStartup('engine', async () => {
  // abortOnError off: a startup failure is thrown to runStartup, which explains it.
  const app = await NestFactory.createApplicationContext(EngineModule, { bufferLogs: true, abortOnError: false });
  app.useLogger(app.get(Logger));
  // Lets the engine finish its current step and release its locks when PM2 restarts it.
  app.enableShutdownHooks();
  const { WORKER_PORT } = app.get<AppConfig>(APP_CONFIG);
  await startHealthServer(WORKER_PORT);
  return `Engine ready, health check on http://127.0.0.1:${WORKER_PORT}/health`;
});
