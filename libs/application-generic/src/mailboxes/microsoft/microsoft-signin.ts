import { createHash, randomBytes } from 'node:crypto';
import { AppError } from '../../errors/error-codes.js';

// "Sign in with Microsoft" for one inbox (docs/sending.md). Plain HTTPS calls to Microsoft's sign-in service and
// Graph; no library, so every request we make is visible here.

export const AUTHORITY = 'https://login.microsoftonline.com';
export const GRAPH = 'https://graph.microsoft.com/v1.0';
const GRAPH_SCOPE = 'https://graph.microsoft.com';

// Exactly what we need, nothing more: send, read replies and move mail, read the signed-in address, stay connected.
export const REQUIRED_SCOPES = ['Mail.Send', 'Mail.ReadWrite', 'User.Read'];
export const REQUESTED_SCOPES = ['offline_access', ...REQUIRED_SCOPES.map((scope) => `${GRAPH_SCOPE}/${scope}`)];

export type MicrosoftApp = { clientId: string; clientSecret: string; tenant: string; redirectUri: string };

export type TokenReply = {
  access_token?: string;
  refresh_token?: string;
  // Asked for with the openid scope: who signed in and in which organisation.
  id_token?: string;
  // Seconds the access token stays valid.
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

/** PKCE: proves the code coming back was asked for by us, so an intercepted code is useless on its own. */
export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function signInUrl(app: MicrosoftApp, state: string, challenge: string, loginHint?: string): string {
  const url = new URL(`${AUTHORITY}/${app.tenant}/oauth2/v2.0/authorize`);
  url.search = new URLSearchParams({
    client_id: app.clientId,
    response_type: 'code',
    redirect_uri: app.redirectUri,
    response_mode: 'query',
    scope: REQUESTED_SCOPES.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    // Reconnecting pre-fills the inbox's own address; a new connect lets the person pick an account.
    ...(loginHint ? { login_hint: loginHint } : { prompt: 'select_account' }),
  }).toString();
  return url.toString();
}

/**
 * The link a company's admin opens to approve Leadoko for its staff, when Microsoft answers a sign-in with
 * "Need admin approval". It asks only for the same delegated permissions each person would grant.
 */
export function adminApprovalUrl(app: MicrosoftApp, state: string): string {
  const url = new URL(`${AUTHORITY}/organizations/v2.0/adminconsent`);
  url.search = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    scope: REQUIRED_SCOPES.map((scope) => `${GRAPH_SCOPE}/${scope}`).join(' '),
    state,
  }).toString();
  return url.toString();
}

export async function exchangeCode(app: MicrosoftApp, code: string, verifier: string) {
  const reply = await tokenRequest(app.tenant, {
    client_id: app.clientId,
    client_secret: app.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: app.redirectUri,
    code_verifier: verifier,
    scope: REQUESTED_SCOPES.join(' '),
  });
  // A code Microsoft refuses (expired, already used) means start again; a token without offline access means a
  // permission was unticked.
  if (reply.error || !reply.access_token) {
    throw new AppError('CONNECT_EXPIRED', undefined, `Microsoft refused the code: ${microsoftReason(reply)}`);
  }
  if (!reply.refresh_token) throw new AppError('MAILBOX_PERMISSIONS_MISSING');
  return { accessToken: reply.access_token, refreshToken: reply.refresh_token, granted: reply.scope ?? '' };
}

/** Microsoft's own error code and the first line of its explanation, for our logs. Holds no tokens. */
export function microsoftReason(reply: { error?: string; error_description?: string }): string {
  const description = (reply.error_description ?? '').split(/\r?\n/)[0]?.slice(0, 300) ?? '';
  return `${reply.error ?? 'no access token'}${description ? `: ${description}` : ''}`;
}

/** The permissions from REQUIRED_SCOPES that the person unticked on Microsoft's consent screen. */
export function missingScopes(granted: string): string[] {
  const have = new Set(granted.split(' ').map((scope) => scope.replace(`${GRAPH_SCOPE}/`, '').toLowerCase()));
  return REQUIRED_SCOPES.filter((scope) => !have.has(scope.toLowerCase()));
}

/** A fresh access token from a stored refresh token. A revoked or expired one means the inbox must reconnect. */
export async function refreshAccessToken(app: MicrosoftApp, refreshToken: string) {
  const reply = await tokenRequest(app.tenant, {
    client_id: app.clientId,
    client_secret: app.clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    scope: REQUESTED_SCOPES.join(' '),
  });
  if (!reply.access_token) throw new ReconnectNeededError(reply.error ?? 'no_token');
  // Microsoft may rotate the refresh token; the new one must replace the stored one.
  return { accessToken: reply.access_token, refreshToken: reply.refresh_token ?? refreshToken };
}

export class ReconnectNeededError extends Error {}

/**
 * Who actually signed in: the address (work accounts have `mail`, personal ones only the sign-in name) and the name
 * Microsoft shows for them, which becomes the name people see, so the customer does not have to type it.
 */
export async function readSignedInProfile(accessToken: string): Promise<{ address: string; displayName?: string }> {
  const me = await graphGet<{ mail?: string | null; userPrincipalName?: string; displayName?: string | null }>(
    `${GRAPH}/me?$select=mail,userPrincipalName,displayName`,
    accessToken
  );
  const address = (me.mail ?? me.userPrincipalName ?? '').toLowerCase();
  if (!address.includes('@')) throw new AppError('MAILBOX_PERMISSIONS_MISSING');
  return { address, displayName: me.displayName?.trim() || undefined };
}

/**
 * What a Microsoft error on the way back means. A company that only lets admins approve apps is "admin";
 * pressing Cancel or declining, including on the "Approval required" screen, is "cancelled"
 * (access_denied, sub-code cancel, AADSTS65004). Anything else went wrong in Microsoft's flow: start again.
 */
export function signInErrorKind(error: string, description: string, subcode = ''): 'admin' | 'cancelled' | 'other' {
  if (/AADSTS(65001|90094|90095)|admin/i.test(`${error} ${description}`)) return 'admin';
  if (error === 'access_denied' || subcode === 'cancel' || /AADSTS65004/.test(description)) return 'cancelled';
  return 'other';
}

export async function tokenRequest(tenant: string, form: Record<string, string>): Promise<TokenReply> {
  const response = await fetch(`${AUTHORITY}/${tenant}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
  return (await response.json()) as TokenReply;
}

/**
 * A token request whose HTTP status matters to the caller: a 429 or 5xx is Microsoft having a bad moment, not an
 * answer about the sign-in. An unreadable body is {}. Only a failed or timed-out connection throws.
 */
export async function postTokenForm(
  fetcher: typeof fetch,
  tenant: string,
  form: Record<string, string>,
  timeoutMs: number
): Promise<{ status: number; reply: TokenReply }> {
  const response = await fetcher(`${AUTHORITY}/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text().catch(() => '');
  try {
    const parsed: unknown = text ? JSON.parse(text) : {};
    return { status: response.status, reply: parsed && typeof parsed === 'object' ? (parsed as TokenReply) : {} };
  } catch {
    return { status: response.status, reply: {} };
  }
}

export async function graphGet<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (response.status === 401 || response.status === 403) throw new AppError('MAILBOX_PERMISSIONS_MISSING');
  if (!response.ok) throw new AppError('MAILBOX_SERVER_UNREACHABLE');
  return (await response.json()) as T;
}
