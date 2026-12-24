import { readFileSync } from 'node:fs';
import { JWT } from 'google-auth-library';
import { AppError } from '../../errors/error-codes.js';

// "Google whole company" (docs/connect.md): the company's super admin authorises our service account's client ID
// with exactly these three scopes, and we then act as each picked person without any password.
export const DELEGATION_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/admin.directory.user.readonly',
];

const DIRECTORY = 'https://admin.googleapis.com/admin/directory/v1/users';
const GMAIL_PROFILE = 'https://gmail.googleapis.com/gmail/v1/users/me/profile';

export type WorkspaceUser = { address: string; name: string };

type ServiceAccountKey = { email: string; key: string };

const serviceAccountKeys = new Map<string, ServiceAccountKey>();

/**
 * Our service account acting as `subject`, always with all three scopes. The email and key are passed in because
 * google-auth-library's JWT does not read them from `keyFile`, and a token request without them is refused.
 */
export function delegatedClient(keyFile: string, subject: string): JWT {
  const { email, key } = serviceAccountKey(keyFile);
  return new JWT({ email, key, scopes: DELEGATION_SCOPES, subject });
}

/**
 * A token acting as `subject`. Google refuses unless the admin authorised exactly our three scopes, so a token at
 * all proves the delegation is complete.
 */
export async function delegatedAccessToken(keyFile: string, subject: string): Promise<string> {
  const client = delegatedClient(keyFile, subject);
  try {
    const { token } = await client.getAccessToken();
    if (!token) throw new Error('no token');
    return token;
  } catch (error) {
    throw new AppError('GRANT_NOT_APPROVED', undefined, googleTokenReason(error));
  }
}

/** Google's own words for a refused token request (e.g. "unauthorized_client"), for logs only. */
export function googleTokenReason(error: unknown): string | undefined {
  const reply = (error as { response?: { data?: { error?: string; error_description?: string } } }).response?.data;
  if (!reply?.error) return error instanceof Error ? error.message : undefined;
  return reply.error_description ? `${reply.error}: ${reply.error_description}` : reply.error;
}

function serviceAccountKey(keyFile: string): ServiceAccountKey {
  const cached = serviceAccountKeys.get(keyFile);
  if (cached) return cached;
  const file = JSON.parse(readFileSync(keyFile, 'utf8')) as { client_email?: string; private_key?: string };
  if (!file.client_email || !file.private_key) {
    throw new Error('GOOGLE_DELEGATION_KEY_FILE is not a service account key (no client_email or private_key)');
  }
  const loaded = { email: file.client_email, key: file.private_key };
  serviceAccountKeys.set(keyFile, loaded);
  return loaded;
}

/** Active staff on the domain, read as the super admin. */
export async function listWorkspaceUsers(keyFile: string, adminEmail: string, domain: string) {
  const token = await delegatedAccessToken(keyFile, adminEmail);
  const users: WorkspaceUser[] = [];
  let pageToken: string | undefined;
  // Capped like Microsoft's: a huge directory must not keep one request busy forever.
  for (let page = 0; page < 20; page += 1) {
    const url = new URL(DIRECTORY);
    url.search = new URLSearchParams({
      domain,
      maxResults: '500',
      projection: 'basic',
      ...(pageToken ? { pageToken } : {}),
    }).toString();
    const reply = await googleGet<{
      users?: { primaryEmail?: string; name?: { fullName?: string }; suspended?: boolean }[];
      nextPageToken?: string;
    }>(url.toString(), token);
    for (const user of reply.users ?? []) {
      if (user.primaryEmail && !user.suspended) {
        users.push({ address: user.primaryEmail.toLowerCase(), name: user.name?.fullName ?? '' });
      }
    }
    pageToken = reply.nextPageToken;
    if (!pageToken) break;
  }
  return users;
}

/** True when Google's directory says this person is a super admin of their domain, read acting as them. */
export async function isWorkspaceSuperAdmin(keyFile: string, address: string): Promise<boolean> {
  const token = await delegatedAccessToken(keyFile, address);
  const response = await fetch(`${DIRECTORY}/${encodeURIComponent(address)}?projection=basic`, {
    headers: { authorization: `Bearer ${token}` },
  });
  // The approval already gave us a token as this person, so a refusal here means they are not an admin at all.
  if (response.status === 403) return false;
  if (!response.ok) throw new AppError('MAILBOX_SERVER_UNREACHABLE');
  return ((await response.json()) as { isAdmin?: boolean }).isAdmin === true;
}

/** Proves we can act as this person's Gmail, and that the address is really theirs, without reading any message. */
export async function checkWorkspaceMailbox(keyFile: string, address: string): Promise<void> {
  const token = await delegatedAccessToken(keyFile, address);
  const profile = await googleGet<{ emailAddress?: string }>(GMAIL_PROFILE, token);
  if (profile.emailAddress?.toLowerCase() !== address) throw new AppError('GRANT_NOT_APPROVED');
}

async function googleGet<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (response.status === 401 || response.status === 403) throw new AppError('GRANT_NOT_APPROVED');
  if (!response.ok) throw new AppError('MAILBOX_SERVER_UNREACHABLE');
  return (await response.json()) as T;
}
