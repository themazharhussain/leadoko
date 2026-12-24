import { existsSync } from 'node:fs';

// End-to-end tests run against their own database and their own Valkey database, so they can never touch dev data
// or be picked up by a running engine. Everything else comes from .env.local.

export const TEST_DATABASE = 'leadoko_test';
const TEST_VALKEY = 'redis://localhost:6380/1';

export function loadE2eEnv(): void {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');

  const database = new URL(
    process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:5432/'
  );
  database.pathname = `/${TEST_DATABASE}`;

  Object.assign(process.env, {
    DATABASE_URL: database.toString(),
    VALKEY_URL: process.env.E2E_VALKEY_URL ?? TEST_VALKEY,
    // Not "test": Better Auth switches off its own security checks (callback address, origin) under NODE_ENV=test,
    // and these tests must check the app exactly as it runs.
    NODE_ENV: 'development',
    APP_ENV: 'local',
    LOG_LEVEL: 'error',
    SYSTEM_EMAIL_PROVIDER: 'log',
    SWAGGER_ENABLED: 'false',
    ENGINE_NODE_ID: 'engine-e2e',
    // Unsubscribe tickets are minted and checked inside the tests only, so any 32+ character value will do.
    LINK_SIGNING_SECRET: process.env.LINK_SIGNING_SECRET || 'e2e-link-signing-secret-at-least-32-chars',
    // Every connect method is switched on with stand-in app settings, so the tests never depend on what a
    // developer's .env.local happens to hold. Calls to Microsoft and Google are faked inside the tests.
    MICROSOFT_CLIENT_ID: 'e2e-microsoft-client',
    MICROSOFT_CLIENT_SECRET: 'e2e-microsoft-secret',
    MICROSOFT_TENANT: 'common',
    MICROSOFT_REDIRECT_URI: 'http://localhost:3001/api/v1/mailboxes/microsoft/callback',
    GOOGLE_DELEGATION_CLIENT_ID: 'e2e-google-delegation-client',
    GOOGLE_DELEGATION_KEY_FILE: 'e2e-google-delegation-key.json',
    GOOGLE_SIGNIN_CLIENT_ID: 'e2e-google-signin-client',
    GOOGLE_SIGNIN_CLIENT_SECRET: 'e2e-google-signin-secret',
    GOOGLE_SIGNIN_REDIRECT_URI: 'http://localhost:3001/api/v1/mailbox-grants/google/callback',
  });

  // Vitest sets TEST=true, which Better Auth also reads as "switch off security checks" (see NODE_ENV above).
  delete process.env.TEST;

  // The one rule these tests must never break: they only ever write to the test database.
  if (new URL(process.env.DATABASE_URL ?? '').pathname !== `/${TEST_DATABASE}`) {
    throw new Error(`End-to-end tests only run against the ${TEST_DATABASE} database`);
  }
}

loadE2eEnv();
