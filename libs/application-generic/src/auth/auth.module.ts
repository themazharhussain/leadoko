import { DB, type Db } from '@leadoko/dal/db';
import { Global, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { EmailOutbox } from '../notify/email-outbox.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { SYSTEM_MAILER } from '../notify/notify.module.js';
import type { SystemMailer } from '../notify/system-mailer.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import { AuthController } from './auth.controller.js';
import { createAuth } from './auth.js';
import { AUTH } from './auth.tokens.js';
import { SessionGuard } from './session.guard.js';
import { SignInLinksController } from './sign-in-links.controller.js';
import { SignInLinksService } from './sign-in-links.service.js';

@Global()
@Module({
  imports: [EmailOutboxModule, WorkspacesModule],
  controllers: [AuthController, SignInLinksController],
  providers: [
    {
      provide: AUTH,
      inject: [APP_CONFIG, DB, SYSTEM_MAILER, EmailOutbox, WorkspacesService],
      useFactory: (
        config: AppConfig,
        db: Db,
        mailer: SystemMailer,
        outbox: EmailOutbox,
        workspaces: WorkspacesService
      ) => {
        // Better Auth stores users and sessions through the same client, so there is one pool, not two.
        return createAuth({ config, db, mailer, outbox, workspaces });
      },
    },
    SessionGuard,
    SignInLinksService,
  ],
  exports: [AUTH, SessionGuard],
})
export class AuthModule {}
