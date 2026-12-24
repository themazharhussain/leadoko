import { Global, Module } from '@nestjs/common';
import { mailHostRulesFrom, useMailHostRules } from '../mailboxes/imap/mail-host-rules.js';
import { type AppConfig, loadConfig } from './config.js';

export const APP_CONFIG = Symbol('APP_CONFIG');

function loadAppConfig(): AppConfig {
  const config = loadConfig(process.env);
  useMailHostRules(mailHostRulesFrom(config));
  return config;
}

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: loadAppConfig }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
