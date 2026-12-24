import { AppError } from '../../errors/error-codes.js';
import { AUTHORITY, type MicrosoftApp, microsoftReason, tokenRequest } from './microsoft-signin.js';

// Before a Microsoft whole-company approval is accepted, the person approving signs in here and Microsoft tells us
// which organisation they belong to and whether they may approve for it (decided 6 Nov 2026). The approval's own
// redirect carries `admin_consent=True&tenant=…` in the address, which anyone can type, so it is never the proof.

// The directory roles that can approve an app's permissions for a whole organisation. Microsoft's role template ids
// are the same in every tenant.
const CONSENTING_ADMIN_ROLES = new Set([
  '62e90394-69f5-4237-9190-012177145e10', // Global Administrator
  'e8611ab8-c189-46e8-94e1-60213ab1f814', // Privileged Role Administrator
]);
const ADMIN_SIGN_IN_SCOPES = 'openid profile email';

export type OrgAdmin = { tenantId: string; email: string };

/** The sign-in link for the admin. PKCE ties the code that comes back to this request. */
export function orgAdminSignInUrl(app: MicrosoftApp, state: string, challenge: string): string {
  const url = new URL(`${AUTHORITY}/organizations/oauth2/v2.0/authorize`);
  url.search = new URLSearchParams({
    client_id: app.clientId,
    response_type: 'code',
    redirect_uri: app.redirectUri,
    response_mode: 'query',
    scope: ADMIN_SIGN_IN_SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

/** Swaps the code for the admin's sign-in and returns their organisation, refusing anyone who may not approve. */
export async function provenOrgAdmin(app: MicrosoftApp, code: string, verifier: string): Promise<OrgAdmin> {
  const reply = await tokenRequest('organizations', {
    client_id: app.clientId,
    client_secret: app.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: app.redirectUri,
    code_verifier: verifier,
    scope: ADMIN_SIGN_IN_SCOPES,
  });
  if (reply.error || !reply.id_token) {
    throw new AppError('CONNECT_EXPIRED', undefined, `Microsoft refused the admin sign-in: ${microsoftReason(reply)}`);
  }
  return readOrgAdmin(reply.id_token);
}

/**
 * The organisation and address in an admin's ID token, when its `wids` name a role that can approve. The token came
 * straight from Microsoft's token endpoint over TLS, so reading it without checking its signature is safe here.
 */
export function readOrgAdmin(idToken: string): OrgAdmin {
  const claims = tokenClaims(idToken);
  const tenantId = typeof claims.tid === 'string' ? claims.tid.toLowerCase() : '';
  const email = String(claims.email ?? claims.preferred_username ?? '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(tenantId)) throw new AppError('CONNECT_EXPIRED', undefined, 'no tenant in the sign-in');
  // No `wids` at all means the app registration does not send roles (Token configuration > groups claim > Directory
  // roles), not that the person is not an admin; the log says which.
  if (!Array.isArray(claims.wids)) {
    throw new AppError('MICROSOFT_ADMIN_NOT_PROVED', undefined, 'the ID token has no wids claim');
  }
  if (!claims.wids.some((role) => CONSENTING_ADMIN_ROLES.has(String(role)))) {
    throw new AppError('MICROSOFT_ADMIN_NOT_PROVED', undefined, `${email} has no role that can approve`);
  }
  return { tenantId, email };
}

function tokenClaims(token: string): Record<string, unknown> {
  try {
    const claims: unknown = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return claims && typeof claims === 'object' ? (claims as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
