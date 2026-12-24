import type { Db } from '@leadoko/dal/db';
import { Logger } from '@nestjs/common';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { magicLink } from 'better-auth/plugins/magic-link';
import { openAPI } from 'better-auth/plugins/open-api';
import { TRIAL_EMAILS } from '../billing/trial.js';
import type { AppConfig } from '../config/config.js';
import { emailContextFrom } from '../notify/email-links.js';
import type { EmailOutbox } from '../notify/email-outbox.js';
import { renderEmail } from '../notify/render-email.js';
import type { SystemMailer } from '../notify/system-mailer.js';
import { displayNameOrFallback } from '../text/display-name.js';
import type { WorkspacesService } from '../workspaces/workspaces.service.js';
import { AUTH_BASE_PATH } from './auth-routes.js';
import { inviteFromMetadata, linkEmailFromMetadata, SIGN_IN_LINK_MINUTES, SIGN_IN_LINK_SECONDS } from './link-email.js';

type AuthDeps = {
  config: AppConfig;
  db: Db;
  mailer: SystemMailer;
  // The welcome email can wait a minute, so it is queued and sent with retries.
  outbox: Pick<EmailOutbox, 'queueEmail'>;
  workspaces: WorkspacesService;
};

const logger = new Logger('Auth');

const OPEN_API_SCHEMA_PATH = '/open-api/generate-schema';

export function createAuth({ config, db, mailer, outbox, workspaces }: AuthDeps) {
  return betterAuth({
    appName: 'Leadoko',
    baseURL: config.BETTER_AUTH_URL,
    basePath: AUTH_BASE_PATH,
    secret: config.BETTER_AUTH_SECRET,
    // Better Auth's models are our Prisma models user, session, account and verification. No transactions
    // (CLAUDE.md, no multi-document transactions): each of its writes stands alone.
    database: prismaAdapter(db, { provider: 'postgresql', transaction: false }),
    trustedOrigins: config.CORS_ORIGINS,
    // Leadoko accounts have no passwords: sign in is always an emailed link.
    emailAndPassword: { enabled: false },
    telemetry: { enabled: false },
    user: {
      additionalFields: {
        // Leadoko staff, not a workspace role. input: false, so no request can set it; only a super admin (admin-staff) or the script.
        role: { type: 'string', required: false, defaultValue: 'user', input: false },
        // Stamped at each sign-in, for staff (admin Customers). input: false, so no request can set it.
        lastSignInAt: { type: 'date', required: false, input: false },
      },
    },
    advanced: {
      cookiePrefix: 'leadoko',
      // Plain http only on a laptop; everywhere else the session cookie is Secure.
      useSecureCookies: config.APP_ENV !== 'local',
      crossSubDomainCookies: config.AUTH_COOKIE_DOMAIN
        ? { enabled: true, domain: config.AUTH_COOKIE_DOMAIN }
        : undefined,
    },
    databaseHooks: {
      // A session is only ever made by signing in with an emailed link, so its start is the sign-in time.
      session: {
        create: {
          after: async (session) => {
            await stampSignIn(db, session.userId);
            await joinInvitingWorkspace(db, workspaces, session.userId);
          },
        },
      },
      user: {
        create: {
          // The name is shown to teammates and in emails, so it goes through the same rules as any typed name.
          before: async (user) => ({ data: { ...user, name: personName(user.name, user.email) } }),
          after: async (user) => {
            // A super admin's account is made for them by staff: no customer workspace, no customer welcome email.
            if ((user as { role?: string }).role === 'super_admin') return;
            try {
              // An invited person joins the workspace that invited them; only an uninvited sign-up gets one of their own.
              const joined = await workspaces.acceptInvitesFor(user.id, user.email);
              if (joined > 0) return;
              await workspaces.createWithOwner(user.id, workspaceName(user.name));
            } catch (error) {
              // Signing in must still work; the person can create a workspace from the app instead.
              logger.error({ err: error, userId: user.id }, 'Could not create the first workspace');
              return;
            }
            await queueWelcome(outbox, user);
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: SIGN_IN_LINK_SECONDS,
        // Our sign-in and sign-up routes (sign-in-links.service.ts) are the only callers, and they pick the email.
        sendMagicLink: async ({ email, url, metadata }) => {
          const context = emailContextFrom(config);
          const invite = inviteFromMetadata(metadata);
          const minutes = SIGN_IN_LINK_MINUTES;
          if (invite) {
            const { invitedBy, workspaceName } = invite;
            const values = {
              workspace_name: workspaceName,
              invited_by: invitedBy,
              button_label: `Open ${workspaceName}`,
              url,
              minutes,
              reason: `You received this because ${invitedBy} added ${email} to ${workspaceName} on Leadoko.`,
            };
            await mailer.send(renderEmail('account/invite', email, values, context));
            return;
          }
          if (linkEmailFromMetadata(metadata) === 'existing-account-link') {
            const reason = `You received this because someone asked to create a Leadoko account with ${email}.`;
            const values = { url, minutes, reason, existing_account: true, email };
            await mailer.send(renderEmail('account/sign-in-link', email, values, context));
            return;
          }
          const reason = `You received this because someone asked to sign in to Leadoko with ${email}.`;
          await mailer.send(renderEmail('account/sign-in-link', email, { url, minutes, reason }, context));
        },
      }),
      // Only so our docs page can list the sign-in routes. Its own docs page is off, and its schema URL is closed
      // whenever our docs are off (disabledPaths below), so it never publishes a map of our routes.
      openAPI({ disableDefaultReference: true }),
    ],
    disabledPaths: config.SWAGGER_ENABLED ? [] : [OPEN_API_SCHEMA_PATH],
  });
}

export type Auth = ReturnType<typeof createAuth>;

// Sent once, to someone who made their own workspace; a person who joined a team was invited and needs no welcome.
async function queueWelcome(
  outbox: Pick<EmailOutbox, 'queueEmail'>,
  user: { id: string; email: string; name: string }
) {
  try {
    const firstName = displayNameOrFallback(user.name.split(' ')[0], 'person', 'there');
    const values = { first_name: firstName, free_emails: TRIAL_EMAILS.toLocaleString('en-US') };
    // Keyed by the new account, so one person is welcomed once.
    await outbox.queueEmail('account/welcome', user.email, values, [user.id]);
  } catch (error) {
    // The account is made either way; a missing welcome email never stops someone signing in.
    logger.error({ err: error, userId: user.id }, 'Could not queue the welcome email');
  }
}

function personName(name: string | null | undefined, email: string): string {
  // "anna.smith@acme.com" becomes "anna smith"; the dots would otherwise look like a domain and be refused.
  const fromEmail = (email.split('@')[0] ?? '').replace(/[._+-]+/g, ' ');
  return displayNameOrFallback(name, 'person', displayNameOrFallback(fromEmail, 'person', 'New user'));
}

function workspaceName(personName: string): string {
  const firstName = personName.split(' ')[0] ?? personName;
  return displayNameOrFallback(`${firstName}'s workspace`, 'workspace', 'My workspace');
}

async function stampSignIn(db: Db, userId: string): Promise<void> {
  try {
    await db.user.update({ where: { id: userId }, data: { lastSignInAt: new Date() } });
  } catch (error) {
    // Signing in must still work; the time is only for staff.
    logger.warn({ err: error, userId }, 'Could not record the sign-in time');
  }
}

// An invite is accepted by signing in with its link, so a person with an account and no workspace joins here. Staff
// never join a customer team.
async function joinInvitingWorkspace(db: Db, workspaces: WorkspacesService, userId: string): Promise<void> {
  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, role: true } });
    if (!user || user.role === 'super_admin') return;
    await workspaces.acceptInvitesFor(userId, user.email);
  } catch (error) {
    logger.error({ err: error, userId }, 'Could not accept the open invites');
  }
}
