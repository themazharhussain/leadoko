// Run with: node --test scripts/setup.test.mjs
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { applySecrets, applyWebUrl, getValue, setup, setValue, withoutNotes } from './setup.mjs';

test('withoutNotes keeps section headers and values, and drops the notes', () => {
  const rule = `# ${'-'.repeat(70)}`;
  const example = `${rule}\n# Title\n${rule}\n# about the app\n\n${rule}\n# Runtime\n${rule}\n# prod: production\nNODE_ENV=development\n`;
  assert.equal(
    withoutNotes(example),
    `${rule}\n# Title\n${rule}\n\n${rule}\n# Runtime\n${rule}\nNODE_ENV=development\n`
  );
});

test('getValue ignores comments and empty values', () => {
  assert.equal(getValue('A=   # note\nB=x # c\n', 'A'), '');
  assert.equal(getValue('A=   # note\nB=x # c\n', 'B'), 'x');
  assert.equal(getValue('A=1\n', 'MISSING'), '');
});

test('setValue keeps the comment and appends when missing', () => {
  assert.equal(setValue('A=   # note\n', 'A', 'v'), 'A=v  # note\n');
  assert.equal(setValue('B=1', 'A', 'v'), 'B=1\nA=v\n');
});

test('applySecrets generates distinct secrets, identical in both files, and is stable on a second run', () => {
  let n = 0;
  const generate = () => `secret-${++n}`;
  const text = 'LINK_SIGNING_SECRET=\nBETTER_AUTH_SECRET=\nMAILBOX_ENCRYPTION_KEY=\n';
  const first = applySecrets(text, text, generate);
  assert.equal(first.api, first.worker);
  const values = ['LINK_SIGNING_SECRET', 'BETTER_AUTH_SECRET', 'MAILBOX_ENCRYPTION_KEY'].map((k) =>
    getValue(first.api, k)
  );
  assert.equal(new Set(values).size, 3);
  const second = applySecrets(first.api, first.worker, generate);
  assert.deepEqual([second.api, second.worker, second.created, second.conflicts], [first.api, first.worker, [], []]);
});

test('applySecrets copies one side to the other and reports conflicts without changing them', () => {
  const api = 'LINK_SIGNING_SECRET=aaa\nBETTER_AUTH_SECRET=bbb\nMAILBOX_ENCRYPTION_KEY=\n';
  const worker = 'LINK_SIGNING_SECRET=\nBETTER_AUTH_SECRET=zzz\nMAILBOX_ENCRYPTION_KEY=\n';
  const result = applySecrets(api, worker, () => 'new');
  assert.equal(getValue(result.worker, 'LINK_SIGNING_SECRET'), 'aaa');
  assert.deepEqual(result.conflicts, ['BETTER_AUTH_SECRET']);
  assert.equal(getValue(result.api, 'BETTER_AUTH_SECRET'), 'bbb');
  assert.equal(getValue(result.api, 'MAILBOX_ENCRYPTION_KEY'), 'new');
});

test('applyWebUrl only fills an empty value', () => {
  assert.equal(applyWebUrl('NEXT_PUBLIC_API_BASE_URL=\n').changed, true);
  assert.equal(applyWebUrl('NEXT_PUBLIC_API_BASE_URL=https://x/api\n').changed, false);
});

test('setup in a temporary folder: creates files, never prints secrets, never overwrites, dry run writes nothing', () => {
  const root = mkdtempSync(join(tmpdir(), 'leadoko-setup-'));
  try {
    cpSync(join(import.meta.dirname, '..', 'apps'), join(root, 'apps'), {
      recursive: true,
      filter: (source) =>
        !source.includes('node_modules') &&
        !source.includes('.next') &&
        !source.includes('dist') &&
        !source.endsWith('.env.local'),
    });
    const out = [];
    const log = (line) => out.push(line);
    const dry = setup({ root, dryRun: true, skipMigrate: false }, log);
    assert.equal(dry, 0);
    assert.throws(() => readFileSync(join(root, 'apps', 'api', '.env.local')));

    assert.equal(setup({ root, dryRun: false, skipMigrate: true }, log), 0);
    const api = readFileSync(join(root, 'apps', 'api', '.env.local'), 'utf8');
    const worker = readFileSync(join(root, 'apps', 'worker', '.env.local'), 'utf8');
    for (const key of ['LINK_SIGNING_SECRET', 'BETTER_AUTH_SECRET', 'MAILBOX_ENCRYPTION_KEY']) {
      const value = getValue(api, key);
      assert.equal(Buffer.from(value, 'base64').length, 32);
      assert.equal(value, getValue(worker, key));
      assert.ok(!out.join('\n').includes(value), `${key} was printed`);
    }
    assert.equal(
      getValue(readFileSync(join(root, 'apps', 'customer', '.env.local'), 'utf8'), 'NEXT_PUBLIC_API_BASE_URL'),
      'http://localhost:3003/api/v1'
    );

    writeFileSync(join(root, 'apps', 'web', '.env.local'), 'NEXT_PUBLIC_API_BASE_URL=https://mine/api/v1\n');
    setup({ root, dryRun: false, skipMigrate: true }, log);
    assert.equal(readFileSync(join(root, 'apps', 'api', '.env.local'), 'utf8'), api);
    assert.equal(
      getValue(readFileSync(join(root, 'apps', 'web', '.env.local'), 'utf8'), 'NEXT_PUBLIC_API_BASE_URL'),
      'https://mine/api/v1'
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
