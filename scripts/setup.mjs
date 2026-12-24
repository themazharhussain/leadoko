// First-time local setup: `pnpm setup:local` (add --dry-run to see what it would do without changing anything).
// Creates each app's .env.local from its .env.example (never overwriting one that exists), fills in the three secrets,
// points the web apps at the API, then creates the database tables. Safe to run again. Secret values are never printed.

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SECRET_KEYS = ['LINK_SIGNING_SECRET', 'BETTER_AUTH_SECRET', 'MAILBOX_ENCRYPTION_KEY'];
export const BACKEND_APPS = ['api', 'worker'];
export const WEB_APPS = ['web', 'customer', 'admin'];
export const API_BASE_URL = 'http://localhost:3003/api/v1';

// The value written after `KEY=` on its line, without a trailing `# comment`; '' when empty or the key is absent.
export function getValue(text, key) {
  const match = text.match(new RegExp(`^${key}=([^\\n]*)$`, 'm'));
  if (!match) return '';
  return match[1]
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2');
}

// Sets `KEY=value`, keeping the line's trailing comment. Appends the line when the key is missing.
export function setValue(text, key, value) {
  const line = new RegExp(`^${key}=([^\\n]*)$`, 'm');
  const match = text.match(line);
  if (!match) return `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${key}=${value}\n`;
  const comment = match[1].match(/\s+#.*$/);
  return text.replace(line, () => `${key}=${value}${comment ? `  ${comment[0].trim()}` : ''}`);
}

export const makeSecret = () => randomBytes(32).toString('base64');

const SECTION_RULE = /^# -{20,}$/;

// A settings file made from .env.example keeps its section headers and values; the notes stay in the example only.
export function withoutNotes(exampleText) {
  const lines = exampleText.split('\n');
  const kept = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (SECTION_RULE.test(line) && SECTION_RULE.test(lines[index + 2] ?? '')) {
      if (kept.length && kept.at(-1) !== '') kept.push('');
      kept.push(line, lines[index + 1], lines[index + 2]);
      index += 2;
    } else if (/^[A-Z_0-9]+=/.test(line)) {
      kept.push(line);
    }
  }
  return `${kept.join('\n')}\n`;
}

// Decides each secret for the api and worker files. Returns the new texts, which keys were created or copied, and
// which keys differ between the two files (those are left alone for the person to resolve).
export function applySecrets(apiText, workerText, generate = makeSecret) {
  let api = apiText;
  let worker = workerText;
  const created = [];
  const copied = [];
  const conflicts = [];
  const used = new Set(
    SECRET_KEYS.flatMap((key) => [getValue(apiText, key), getValue(workerText, key)]).filter(Boolean)
  );
  for (const key of SECRET_KEYS) {
    const a = getValue(api, key);
    const w = getValue(worker, key);
    if (a && w) {
      if (a !== w) conflicts.push(key);
    } else if (a || w) {
      const value = a || w;
      if (!a) api = setValue(api, key, value);
      if (!w) worker = setValue(worker, key, value);
      copied.push(key);
    } else {
      let value = generate();
      while (used.has(value)) value = generate();
      used.add(value);
      api = setValue(api, key, value);
      worker = setValue(worker, key, value);
      created.push(key);
    }
  }
  return { api, worker, created, copied, conflicts };
}

// Fills NEXT_PUBLIC_API_BASE_URL in a web app's settings when it is empty.
export function applyWebUrl(text) {
  if (getValue(text, 'NEXT_PUBLIC_API_BASE_URL')) return { text, changed: false };
  return { text: setValue(text, 'NEXT_PUBLIC_API_BASE_URL', API_BASE_URL), changed: true };
}

function parseArgs(argv) {
  const options = { dryRun: false, skipMigrate: false, root: resolve(dirname(fileURLToPath(import.meta.url)), '..') };
  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--skip-migrate') options.skipMigrate = true;
    else if (arg.startsWith('--root=')) options.root = resolve(arg.slice('--root='.length));
    else throw new Error(`Unknown option ${arg}. Use --dry-run, --skip-migrate or --root=<folder>.`);
  }
  return options;
}

export function setup({ root, dryRun, skipMigrate }, log = (line) => process.stdout.write(`${line}\n`)) {
  const say = (message) => log(dryRun ? `[dry run] ${message}` : message);
  const files = new Map(); // path -> final text
  const read = (app) => {
    const target = join(root, 'apps', app, '.env.local');
    const example = join(root, 'apps', app, '.env.example');
    if (existsSync(target)) return { target, text: readFileSync(target, 'utf8'), existed: true };
    if (!existsSync(example)) throw new Error(`Missing apps/${app}/.env.example`);
    return { target, text: withoutNotes(readFileSync(example, 'utf8')), existed: false };
  };

  const loaded = Object.fromEntries([...BACKEND_APPS, ...WEB_APPS].map((app) => [app, read(app)]));
  for (const app of Object.keys(loaded)) {
    say(`apps/${app}/.env.local: ${loaded[app].existed ? 'already there, keeping it' : 'created from .env.example'}`);
  }

  const secrets = applySecrets(loaded.api.text, loaded.worker.text);
  files.set(loaded.api.target, secrets.api);
  files.set(loaded.worker.target, secrets.worker);
  if (secrets.created.length) say(`Generated new secrets: ${secrets.created.join(', ')} (same in api and worker)`);
  if (secrets.copied.length) say(`Made api and worker match for: ${secrets.copied.join(', ')}`);
  if (!secrets.created.length && !secrets.copied.length && !secrets.conflicts.length) say('Secrets already set');
  for (const key of secrets.conflicts) {
    say(`WARNING: ${key} differs between apps/api/.env.local and apps/worker/.env.local. Make them the same.`);
  }

  for (const app of WEB_APPS) {
    const result = applyWebUrl(loaded[app].text);
    files.set(loaded[app].target, result.text);
    if (result.changed) say(`apps/${app}: NEXT_PUBLIC_API_BASE_URL set to ${API_BASE_URL}`);
  }

  if (!dryRun) {
    for (const [path, text] of files) {
      const app = [...BACKEND_APPS, ...WEB_APPS].find((name) => loaded[name].target === path);
      if (!loaded[app].existed || loaded[app].text !== text) writeFileSync(path, text, { mode: 0o600 });
    }
  }

  const databaseUrl = getValue(files.get(loaded.api.target), 'DATABASE_URL');
  if (!databaseUrl) throw new Error('DATABASE_URL is empty in apps/api/.env.local.');
  if (skipMigrate) {
    say('Skipping the database tables (--skip-migrate)');
  } else if (dryRun) {
    say('Would create the database tables: pnpm --filter @leadoko/dal db:migrate:deploy');
  } else {
    log('Creating the database tables...');
    const run = spawnSync('pnpm', ['--filter', '@leadoko/dal', 'db:migrate:deploy'], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: databaseUrl },
    });
    if (run.status !== 0) {
      log('\nThe database tables could not be created. Is PostgreSQL running? Start it with: docker compose up -d');
      return 1;
    }
  }

  log('\nDone. Next: run `pnpm dev`, then open http://localhost:3001/signup.');
  log('The sign-in link is printed in that terminal. Then add your own Hunter, Anthropic and MillionVerifier keys');
  log('in the dashboard under Settings, API keys.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = setup(parseArgs(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
    process.exitCode = 1;
  }
}
