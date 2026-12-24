import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { runStartup } from '@leadoko/application-generic/logger/startup';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { EngineModule } from './engine.module.js';

await runStartup('engine', async () => {
  // abortOnError off: a startup failure is thrown to runStartup, which explains it.
  const app = await NestFactory.createApplicationContext(EngineModule, { bufferLogs: true, abortOnError: false });
  app.useLogger(app.get(Logger));
  // Lets the engine finish its current step and release its locks when PM2 restarts it.
  app.enableShutdownHooks();
  return 'Engine ready';
});
