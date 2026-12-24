// Run with: node --test scripts/setup-production.test.mjs
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { getValue } from './setup.mjs';
import { addressesFor, backendText, cleanDomain, setupProduction, webText } from './setup-production.mjs';

const ROOT = join(import.meta.dirname, '..');
const APPS = ['api', 'worker', 'web', 'customer', 'admin'];

function copyOfExamples() {
  const root = mkdtempSync(join(tmpdir(), 'leadoko-prod-'));
  for (const app of APPS) {
    mkdirSync(join(root, 'apps', app), { recursive: true });
    cpSync(join(ROOT, 'apps', app, '.env.example'), join(root, 'apps', app, '.env.example'));
  }
  mkdirSync(join(root, 'deploy'));
  return root;
}

test('cleanDomain accepts a domain however it is typed, and refuses anything else', () => {
  assert.equal(cleanDomain('https://Leadoko.Example.com/'), 'leadoko.example.com');
  assert.equal(cleanDomain('leadoko.example.com'), 'leadoko.example.com');
  assert.equal(cleanDomain('localhost'), null);
  assert.equal(cleanDomain('bad domain.com'), null);
  assert.equal(cleanDomain(undefined), null);
});

test('addressesFor puts the website on the domain and the rest on subdomains', () => {
  assert.deepEqual(addressesFor('leadoko.example.com'), {
    web: 'https://leadoko.example.com',
    customer: 'https://app.leadoko.example.com',
    admin: 'https://admin.leadoko.example.com',
    api: 'https://api.leadoko.example.com',
  });
});

test('backendText fills the production values and keeps the cookie on the domain', () => {
  const example = readFileSync(join(ROOT, 'apps/api/.env.example'), 'utf8');
  const text = backendText(example, {
    domain: 'leadoko.example.com',
    databasePassword: 'dbpass',
    valkeyPassword: 'vkpass',
    engineNodeId: 'engine-1',
  });
  assert.equal(getValue(text, 'APP_ENV'), 'production');
  assert.equal(getValue(text, 'SWAGGER_ENABLED'), 'false');
  assert.equal(getValue(text, 'AUTH_COOKIE_DOMAIN'), 'leadoko.example.com');
  assert.equal(getValue(text, 'BETTER_AUTH_URL'), 'https://api.leadoko.example.com');
  assert.equal(getValue(text, 'DATABASE_URL'), 'postgresql://leadoko:dbpass@127.0.0.1:5432/leadoko');
  assert.equal(getValue(text, 'VALKEY_URL'), 'redis://:vkpass@127.0.0.1:6379/0');
  assert.equal(
    getValue(text, 'CORS_ORIGINS'),
    'https://leadoko.example.com,https://app.leadoko.example.com,https://admin.leadoko.example.com'
  );
  // Google and Microsoft stay off until their ids are filled in, or the app would refuse to start.
  assert.equal(getValue(text, 'MICROSOFT_REDIRECT_URI'), '');
});

test('backendText writes the worker only the settings the worker reads', () => {
  const example = readFileSync(join(ROOT, 'apps/worker/.env.example'), 'utf8');
  const text = backendText(example, {
    domain: 'leadoko.example.com',
    databasePassword: 'dbpass',
    valkeyPassword: 'vkpass',
    engineNodeId: 'engine-1',
  });
  assert.equal(getValue(text, 'DATABASE_URL'), 'postgresql://leadoko:dbpass@127.0.0.1:5432/leadoko');
  assert.equal(getValue(text, 'CUSTOMER_URL'), 'https://app.leadoko.example.com');
  for (const apiOnly of ['ADMIN_URL', 'CORS_ORIGINS', 'SWAGGER_ENABLED', 'BETTER_AUTH_URL', 'AUTH_COOKIE_DOMAIN']) {
    assert.doesNotMatch(text, new RegExp(`^${apiOnly}=`, 'm'), `${apiOnly} is api only`);
  }
});

test('webText points every web app at the API', () => {
  const example = readFileSync(join(ROOT, 'apps/customer/.env.example'), 'utf8');
  const text = webText(example, 'leadoko.example.com');
  assert.equal(getValue(text, 'NEXT_PUBLIC_API_BASE_URL'), 'https://api.leadoko.example.com/api/v1');
  assert.equal(getValue(text, 'NEXT_PUBLIC_CUSTOMER_URL'), 'https://app.leadoko.example.com');
});

test('setupProduction writes private files with shared secrets, and never changes them on a second run', () => {
  const root = copyOfExamples();
  try {
    const lines = [];
    assert.equal(
      setupProduction({ domain: 'leadoko.example.com', root, dryRun: false }, (l) => lines.push(l)),
      0
    );
    const api = readFileSync(join(root, 'apps/api/.env.production'), 'utf8');
    const worker = readFileSync(join(root, 'apps/worker/.env.production'), 'utf8');
    for (const key of ['LINK_SIGNING_SECRET', 'BETTER_AUTH_SECRET', 'MAILBOX_ENCRYPTION_KEY', 'DATABASE_URL']) {
      assert.ok(getValue(api, key), `${key} is set`);
      assert.equal(getValue(api, key), getValue(worker, key));
    }
    assert.equal(statSync(join(root, 'apps/api/.env.production')).mode & 0o777, 0o600);
    const deployEnv = readFileSync(join(root, 'deploy/.env'), 'utf8');
    assert.match(deployEnv, /^LEADOKO_DOMAIN=leadoko\.example\.com$/m);
    assert.ok(getValue(api, 'DATABASE_URL').includes(getValue(deployEnv, 'POSTGRES_PASSWORD')));
    assert.ok(!lines.join('\n').includes(getValue(api, 'BETTER_AUTH_SECRET')), 'no secret is printed');

    writeFileSync(join(root, 'apps/web/.env.production'), 'KEEP=1\n');
    setupProduction({ domain: 'other.example.com', root, dryRun: false }, () => {});
    assert.equal(readFileSync(join(root, 'apps/api/.env.production'), 'utf8'), api);
    assert.equal(readFileSync(join(root, 'apps/web/.env.production'), 'utf8'), 'KEEP=1\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('setupProduction refuses a missing domain and writes nothing on a dry run', () => {
  const root = copyOfExamples();
  try {
    assert.equal(
      setupProduction({ domain: '', root, dryRun: false }, () => {}),
      1
    );
    assert.equal(
      setupProduction({ domain: 'leadoko.example.com', root, dryRun: true }, () => {}),
      0
    );
    assert.throws(() => statSync(join(root, 'deploy/.env')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
