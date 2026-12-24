// Production settings for one server: `pnpm setup:production leadoko.example.com` (add --dry-run to preview).
// Writes every app's .env.production from its .env.example with the four addresses under that domain, fresh secrets
// shared by the api and worker, and deploy/.env with the database and Valkey passwords. A file that already exists is
// never changed, so running it again is safe. Secret values are never printed. docs/deploy.md, Free on one server.

import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applySecrets, BACKEND_APPS, setValue, WEB_APPS, withoutNotes } from './setup.mjs';

const DOMAIN_PATTERN = /^(?=.{4,200}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const DATABASE_NAME = 'leadoko';

/** The four public addresses for a domain: the website on the domain itself, the rest on subdomains of it. */
export function addressesFor(domain) {
  return {
    web: `https://${domain}`,
    customer: `https://app.${domain}`,
    admin: `https://admin.${domain}`,
    api: `https://api.${domain}`,
  };
}

/** Normalises what was typed (`https://Leadoko.Example.com/` becomes `leadoko.example.com`), or null if it is no domain. */
export function cleanDomain(input) {
  const domain = String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  return DOMAIN_PATTERN.test(domain) ? domain : null;
}

// Hex keeps the passwords safe inside a postgresql:// or redis:// URL without escaping.
export const makePassword = () => randomBytes(24).toString('hex');

/** One backend app's production settings (api or worker, from its own .env.example), minus the three shared secrets. */
export function backendText(exampleText, { domain, databasePassword, valkeyPassword, engineNodeId }) {
  const urls = addressesFor(domain);
  const values = {
    NODE_ENV: 'production',
    APP_ENV: 'production',
    API_URL: urls.api,
    WEB_URL: urls.web,
    CUSTOMER_URL: urls.customer,
    ADMIN_URL: urls.admin,
    CORS_ORIGINS: [urls.web, urls.customer, urls.admin].join(','),
    SWAGGER_ENABLED: 'false',
    ENGINE_NODE_ID: engineNodeId,
    // Sending starts off; switch it on once a test campaign looks right.
    SENDING_DISABLED: 'true',
    // Each workspace pays for its own keys, so paid calls are on.
    PAID_CALLS_DISABLED: 'false',
    DATABASE_URL: `postgresql://leadoko:${databasePassword}@127.0.0.1:5432/${DATABASE_NAME}`,
    VALKEY_URL: `redis://:${valkeyPassword}@127.0.0.1:6379/0`,
    BETTER_AUTH_URL: urls.api,
    AUTH_COOKIE_DOMAIN: domain,
    SYSTEM_EMAIL_PROVIDER: 'resend',
    SYSTEM_EMAIL_FROM: `Leadoko <hello@${domain}>`,
    SYSTEM_EMAIL_REPLY_TO: '',
  };
  // Each app's example lists only what that app reads, so a key it leaves out is never added.
  const listed = (key) => new RegExp(`^${key}=`, 'm').test(exampleText);
  return Object.entries(values)
    .filter(([key]) => listed(key))
    .reduce((text, [key, value]) => setValue(text, key, value), exampleText);
}

/** A web app's settings for production: where the other apps and the API live. */
export function webText(exampleText, domain) {
  const urls = addressesFor(domain);
  const values = {
    NEXT_PUBLIC_SITE_URL: urls.web,
    NEXT_PUBLIC_CUSTOMER_URL: urls.customer,
    NEXT_PUBLIC_ADMIN_URL: urls.admin,
    NEXT_PUBLIC_API_BASE_URL: `${urls.api}/api/v1`,
  };
  return Object.entries(values).reduce((text, [key, value]) => setValue(text, key, value), exampleText);
}

/** deploy/.env: read by deploy/docker-compose.yml and deploy/deploy.sh. */
export function deployEnvText({ domain, databasePassword, valkeyPassword }) {
  return [
    '# Written by `pnpm setup:production`. Never commit this file.',
    `LEADOKO_DOMAIN=${domain}`,
    `POSTGRES_PASSWORD=${databasePassword}`,
    `VALKEY_PASSWORD=${valkeyPassword}`,
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')));
  const rootIndex = argv.indexOf('--root');
  const words = argv.filter((arg, index) => !arg.startsWith('--') && index !== rootIndex + 1);
  return {
    domain: words[0],
    dryRun: flags.has('--dry-run'),
    root: rootIndex >= 0 ? resolve(argv[rootIndex + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  };
}

/** Writes the files; returns the exit code. */
export function setupProduction({ domain: typed, root, dryRun }, log = (line) => process.stdout.write(`${line}\n`)) {
  const domain = cleanDomain(typed);
  if (!domain) {
    log('Give the domain the website will live on, e.g. pnpm setup:production leadoko.example.com');
    return 1;
  }
  const write = (path, text) => {
    if (dryRun) return log(`would write ${path}`);
    writeFileSync(join(root, path), text);
    chmodSync(join(root, path), 0o600);
    log(`wrote ${path}`);
  };
  const exists = (path) => existsSync(join(root, path));
  const read = (path) => readFileSync(join(root, path), 'utf8');

  const deployEnv = 'deploy/.env';
  const passwords = exists(deployEnv)
    ? passwordsFrom(read(deployEnv))
    : { databasePassword: makePassword(), valkeyPassword: makePassword() };
  if (exists(deployEnv)) log(`kept ${deployEnv}`);
  else write(deployEnv, deployEnvText({ domain, ...passwords }));

  const [apiPath, workerPath] = BACKEND_APPS.map((app) => `apps/${app}/.env.production`);
  if (exists(apiPath) || exists(workerPath)) {
    log(`kept ${apiPath} and ${workerPath}: delete both to write them again`);
  } else {
    const settings = { domain, ...passwords, engineNodeId: 'engine-1' };
    const api = backendText(withoutNotes(read('apps/api/.env.example')), settings);
    const worker = backendText(withoutNotes(read('apps/worker/.env.example')), settings);
    const shared = applySecrets(api, worker);
    write(apiPath, shared.api);
    write(workerPath, shared.worker);
  }

  for (const app of WEB_APPS) {
    const path = `apps/${app}/.env.production`;
    if (exists(path)) log(`kept ${path}`);
    else write(path, webText(withoutNotes(read(`apps/${app}/.env.example`)), domain));
  }

  const urls = addressesFor(domain);
  log('');
  log(`Website ${urls.web}  Dashboard ${urls.customer}  Admin ${urls.admin}  API ${urls.api}`);
  log(
    `Still to fill in apps/api/.env.production and apps/worker/.env.production: RESEND_API_KEY, SYSTEM_EMAIL_REPLY_TO,`
  );
  log('and the Google and Microsoft settings if you use them, with these redirect addresses:');
  log(`  ${urls.api}/mailboxes/google/callback`);
  log(`  ${urls.api}/mailboxes/microsoft/callback`);
  return 0;
}

function passwordsFrom(text) {
  const value = (key) => text.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim() ?? '';
  return { databasePassword: value('POSTGRES_PASSWORD'), valkeyPassword: value('VALKEY_PASSWORD') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = setupProduction(parseArgs(process.argv.slice(2)));
}
