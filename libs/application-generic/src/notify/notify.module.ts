import { Global, Logger, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { createSystemMailer } from './system-mailer.js';

export const SYSTEM_MAILER = Symbol('SYSTEM_MAILER');

@Global()
@Module({
  providers: [
    {
      provide: SYSTEM_MAILER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => createSystemMailer(config, new Logger('SystemMailer')),
    },
  ],
  exports: [SYSTEM_MAILER],
})
export class NotifyModule {}
