import { AppError } from '../../errors/error-codes.js';
import { AUTHORITY, GRAPH, graphGet, type MicrosoftApp, tokenRequest } from './microsoft-signin.js';

// "Microsoft whole company" (docs/sending.md): a Global Administrator consents once, and we act as the app itself
// for that organisation. Application permissions reach every mailbox there, so we only ever touch picked ones.

export const REQUIRED_APP_ROLES = ['Mail.Send', 'Mail.ReadWrite', 'User.Read.All'];

export type OrgUser = { address: string; name: string };

/** The admin consent link. `.default` asks for exactly the application permissions set on our app registration. */
export function orgConsentUrl(app: MicrosoftApp, state: string): string {
  const url = new URL(`${AUTHORITY}/organizations/v2.0/adminconsent`);
  url.search = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: app.redirectUri,
    scope: 'https://graph.microsoft.com/.default',
    state,
  }).toString();
  return url.toString();
}

/**
 * A token for the organisation, and proof the consent covers every permission we need. A consent given before a
 * permission was added to our app does not include it, so we check the roles in the token, not just that one came.
 */
export async function orgAccessToken(app: MicrosoftApp, tenantId: string): Promise<string> {
  const reply = await tokenRequest(tenantId, {
    client_id: app.clientId,
    client_secret: app.clientSecret,
    grant_type: 'client_credentials',
    scope: 'https://graph.microsoft.com/.default',
  });
  if (!reply.access_token || !hasRequiredAppRoles(reply.access_token)) throw new AppError('GRANT_NOT_APPROVED');
  return reply.access_token;
}

/** Whether an organisation token carries every application permission we need (see orgAccessToken). */
export function hasRequiredAppRoles(accessToken: string): boolean {
  const roles = tokenRoles(accessToken);
  return REQUIRED_APP_ROLES.every((role) => roles.includes(role));
}

/** The tenant id in a Microsoft issuer, e.g. https://login.microsoftonline.com/{tid}/v2.0, and nothing else. */
export function tenantFromIssuer(issuer: unknown): string | null {
  if (typeof issuer !== 'string') return null;
  const match = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f-]{36})\/v2\.0$/i.exec(issuer);
  return match?.[1]?.toLowerCase() ?? null;
}

/**
 * The organisation a domain belongs to, from Microsoft's public sign-in metadata. A domain verified in a Microsoft
 * 365 organisation answers with that organisation's tenant id; any other domain answers with nothing.
 */
export async function tenantForDomain(domain: string): Promise<string | null> {
  try {
    const response = await fetch(`${AUTHORITY}/${encodeURIComponent(domain)}/v2.0/.well-known/openid-configuration`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    return tenantFromIssuer(((await response.json()) as { issuer?: string }).issuer);
  } catch {
    return null;
  }
}

/** Staff of the organisation with an address on the proven domain, for the customer to pick from. */
export async function listOrgUsers(accessToken: string, domain: string): Promise<OrgUser[]> {
  const users: OrgUser[] = [];
  let url: string | undefined = `${GRAPH}/users?$select=mail,displayName,accountEnabled&$top=999`;
  // Graph pages large directories; follow the pages, capped so a huge tenant cannot keep us busy forever.
  for (let page = 0; url && page < 20; page += 1) {
    const reply: {
      value: { mail?: string; displayName?: string; accountEnabled?: boolean }[];
      '@odata.nextLink'?: string;
    } = await graphGet(url, accessToken);
    for (const user of reply.value) {
      const address = user.mail?.toLowerCase();
      if (address?.endsWith(`@${domain}`) && user.accountEnabled !== false) {
        users.push({ address, name: user.displayName ?? '' });
      }
    }
    url = reply['@odata.nextLink'];
  }
  return users;
}

/** Proves the app can open this person's mailbox, without reading any message. */
export async function checkOrgMailbox(accessToken: string, address: string): Promise<void> {
  await graphGet(`${GRAPH}/users/${encodeURIComponent(address)}/mailFolders/inbox?$select=id`, accessToken);
}

function tokenRoles(accessToken: string): string[] {
  // The token came straight from Microsoft over TLS, so reading its payload without verifying it is safe here.
  const payload = accessToken.split('.')[1] ?? '';
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { roles?: string[] };
    return claims.roles ?? [];
  } catch {
    return [];
  }
}
