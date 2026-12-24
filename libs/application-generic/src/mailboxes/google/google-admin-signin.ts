import { randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../errors/error-codes.js';

// "Sign in with Google" as the domain's admin: the easy proof for a Google whole-company connect (docs/connect.md).
// Only the person's verified address is asked for, nothing in their mailbox, so this needs no Google app review.

export type GoogleSignInApp = { clientId: string; clientSecret: string; redirectUri: string };

const SCOPES = ['openid', 'email'];

/** A fresh value Google puts in the id token, so the token that comes back must be for this very sign-in. */
export function newNonce(): string {
  return randomBytes(16).toString('base64url');
}

export function adminSignInUrl(app: GoogleSignInApp, state: string, nonce: string, domain?: string) {
  return client(app).generateAuthUrl({
    scope: SCOPES,
    state,
    nonce,
    // Always ask which account: the browser may be signed in to Google as someone who is not an admin.
    prompt: 'select_account',
    // Only a hint for Google's account list; the domain is checked again on the way back.
    ...(domain ? { hd: domain } : {}),
  });
}

/** Who Google confirms signed in, and their Workspace domain. Throws for a personal account or another domain. */
export async function adminSignIn(app: GoogleSignInApp, code: string, nonce: string, domain?: string) {
  const google = client(app);
  const { tokens } = await google.getToken(code).catch((error: unknown) => {
    throw new AppError('CONNECT_EXPIRED', undefined, `Google refused the sign-in code: ${String(error)}`);
  });
  if (!tokens.id_token) throw new AppError('CONNECT_EXPIRED', undefined, 'Google returned no id token');
  const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: app.clientId });
  return checkedAdmin(ticket.getPayload(), nonce, domain);
}

/** The checks on Google's signed answer, kept apart so they are tested without Google. */
export function checkedAdmin(
  payload: { email?: string; email_verified?: boolean; hd?: string; nonce?: string } | undefined,
  nonce: string,
  domain?: string
): { email: string; domain: string } {
  if (!payload || payload.nonce !== nonce) throw new AppError('CONNECT_EXPIRED', undefined, 'id token nonce mismatch');
  const email = payload.email?.toLowerCase();
  if (!email || payload.email_verified !== true) {
    throw new AppError('GRANT_ADMIN_NOT_PROVED', undefined, 'Google did not confirm the address');
  }
  // hd is set only for Google Workspace accounts: a personal Gmail account has no company domain to connect.
  const workspaceDomain = payload.hd?.toLowerCase();
  if (!workspaceDomain || !email.endsWith(`@${workspaceDomain}`)) {
    throw new AppError('GRANT_WORKSPACE_ACCOUNT_NEEDED', undefined, `${email} is not a Workspace account`);
  }
  if (domain && workspaceDomain !== domain) {
    throw new AppError('GRANT_ADMIN_NOT_PROVED', `${email} is not an account on ${domain}.`);
  }
  return { email, domain: workspaceDomain };
}

function client(app: GoogleSignInApp): OAuth2Client {
  return new OAuth2Client({ clientId: app.clientId, clientSecret: app.clientSecret, redirectUri: app.redirectUri });
}
