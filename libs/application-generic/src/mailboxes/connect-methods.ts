import type { AppConfig } from '../config/config.js';
import type { GoogleSignInApp } from './google/google-admin-signin.js';
import { DELEGATION_SCOPES } from './google/google-workspace.js';
import { LISTED_PRESETS, PRESETS } from './imap/mail-servers.js';
import { MAX_IMPORT_ROWS } from './imports/mailbox-import.schema.js';
import type { MicrosoftApp } from './microsoft/microsoft-signin.js';

/** Microsoft's app settings, or null when Microsoft connects are switched off (docs/sending.md, Settings). */
export function microsoftApp(config: AppConfig): MicrosoftApp | null {
  const { MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET, MICROSOFT_REDIRECT_URI, MICROSOFT_TENANT } = config;
  if (!MICROSOFT_CLIENT_ID || !MICROSOFT_CLIENT_SECRET || !MICROSOFT_REDIRECT_URI) return null;
  return {
    clientId: MICROSOFT_CLIENT_ID,
    clientSecret: MICROSOFT_CLIENT_SECRET,
    tenant: MICROSOFT_TENANT,
    redirectUri: MICROSOFT_REDIRECT_URI,
  };
}

/** Our Google service account, or null when Google whole-company connects are switched off. */
export function googleDelegation(config: AppConfig): { clientId: string; keyFile: string } | null {
  const { GOOGLE_DELEGATION_CLIENT_ID, GOOGLE_DELEGATION_KEY_FILE } = config;
  return GOOGLE_DELEGATION_CLIENT_ID && GOOGLE_DELEGATION_KEY_FILE
    ? { clientId: GOOGLE_DELEGATION_CLIENT_ID, keyFile: GOOGLE_DELEGATION_KEY_FILE }
    : null;
}

/** The admin's "Sign in with Google", or null when it is switched off (the DNS record still works). */
export function googleSignIn(config: AppConfig): GoogleSignInApp | null {
  const { GOOGLE_SIGNIN_CLIENT_ID, GOOGLE_SIGNIN_CLIENT_SECRET, GOOGLE_SIGNIN_REDIRECT_URI } = config;
  return GOOGLE_SIGNIN_CLIENT_ID && GOOGLE_SIGNIN_CLIENT_SECRET && GOOGLE_SIGNIN_REDIRECT_URI
    ? {
        clientId: GOOGLE_SIGNIN_CLIENT_ID,
        clientSecret: GOOGLE_SIGNIN_CLIENT_SECRET,
        redirectUri: GOOGLE_SIGNIN_REDIRECT_URI,
      }
    : null;
}

/** What the app should offer on its "Add inbox" screen. */
export function connectMethods(config: AppConfig) {
  const google = googleDelegation(config);
  const microsoft = microsoftApp(config) !== null;
  return {
    googleAppPassword: true,
    googleWorkspace: google
      ? {
          enabled: true,
          clientId: google.clientId,
          scopes: DELEGATION_SCOPES.join(','),
          adminSignIn: googleSignIn(config) !== null,
        }
      : { enabled: false },
    microsoft,
    microsoftOrg: microsoft,
    // Zoho and Namecheap get their own buttons; "Other" covers the rest with typed or recognised settings.
    otherProviders: {
      enabled: true,
      listed: LISTED_PRESETS.map((listed) => ({ ...listed, settings: PRESETS[listed.preset] })),
    },
    bulkImport: { enabled: true, maxRows: MAX_IMPORT_ROWS },
  };
}
