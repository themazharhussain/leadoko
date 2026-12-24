import 'reflect-metadata';
import { SignInLinksService } from '@leadoko/application-generic/auth/sign-in-links.service';
import type { AppConfig } from '@leadoko/application-generic/config/config';
import { APP_CONFIG } from '@leadoko/application-generic/config/config.module';
import { SYSTEM_MAILER } from '@leadoko/application-generic/notify/notify.module';
import type { SystemEmail, SystemMailer } from '@leadoko/application-generic/notify/system-mailer';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { ApiModule } from '../src/api.module.js';
import { configureApi, createApiAdapter } from '../src/app-setup.js';

/** Keeps every email in memory, so a test can open the sign-in link it was sent. */
export class CapturingMailer implements SystemMailer {
  readonly sent: SystemEmail[] = [];

  async send(email: SystemEmail): Promise<void> {
    this.sent.push(email);
  }

  sentTo(address: string): SystemEmail[] {
    return this.sent.filter((sent) => sent.to === address);
  }

  // The newest email that carries a sign-in link: a welcome email can arrive after the link that made the account.
  lastLinkTo(address: string): string {
    const links = this.sentTo(address).map((email) => email.text.match(SIGN_IN_LINK)?.[0]);
    const link = links.filter(Boolean).at(-1);
    if (!link) throw new Error(`No sign-in link was sent to ${address}`);
    return link;
  }
}

const SIGN_IN_LINK = /https?:\/\/\S+\/api\/v1\/auth\/magic-link\/verify\?\S+/;

export type TestApi = {
  app: NestFastifyApplication;
  mailer: CapturingMailer;
  // Sign-in emails go out after the reply (docs/security.md); this waits for every one already asked for.
  linksSent: () => Promise<void>;
};

/** A provider replaced for one test file, e.g. a fake for a call to Google. */
export type TestOverride = { provide: symbol; useValue: unknown };

/** The real api, built the same way as main.ts, with only the mailer swapped. Requests go in without a port. */
export async function startTestApi(overrides: TestOverride[] = []): Promise<TestApi> {
  const mailer = new CapturingMailer();
  let builder = Test.createTestingModule({ imports: [ApiModule] })
    .overrideProvider(SYSTEM_MAILER)
    .useValue(mailer);
  for (const override of overrides) builder = builder.overrideProvider(override.provide).useValue(override.useValue);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(createApiAdapter(), {
    logger: false,
    rawBody: true,
  });
  configureApi(app, app.get<AppConfig>(APP_CONFIG));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  const links = app.get(SignInLinksService);
  return { app, mailer, linksSent: () => links.whenSent() };
}
