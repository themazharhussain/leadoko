import '@leadoko/application-generic/config/load-env';
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { askToContinue } from '@leadoko/application-generic/cli/ask-to-continue';
import { databaseName } from '@leadoko/application-generic/cli/database-name';
import { loadConfig } from '@leadoko/application-generic/config/config';
import {
  checkConversation,
  type DraftConversation,
  threadKeys,
  wordTriples,
} from '@leadoko/application-generic/warmup/library/check-conversation';
import { createDb } from '@leadoko/dal/db';

// Script: adds warm-up conversations from a JSON file (an array of { topic, turns: [{ subject, body }] }) to the
// shared library. Usage: npm run script -- warmup-library-import <file.json>
// Every conversation is checked first (libs/application-generic/src/warmup/library/check-conversation.ts), against the library and against
// the rest of the file; it lists what passes and why the rest fail, then asks you to type "yes". Safe to run twice:
// a conversation already in the library fails the duplicate check.

const print = (line: string) => process.stdout.write(`${line}\n`);
const file = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
if (!file) {
  print('Usage: npm run script -- warmup-library-import <file.json>');
  process.exit(1);
}

const config = loadConfig(process.env);
const drafts = JSON.parse(readFileSync(file, 'utf8')) as DraftConversation[];
const db = createDb({ url: config.DATABASE_URL, poolSize: 1 });
const database = databaseName(config.DATABASE_URL);
print(`Database: ${database}`);

try {
  const existing = (await db.warmupConversation.findMany({ select: { turns: true } })).map((c) =>
    wordTriples(c.turns.map((turn) => turn.body).join(' '))
  );
  const accepted: DraftConversation[] = [];
  const reasons = new Map<string, number>();
  for (const draft of drafts) {
    const result = checkConversation(draft, existing);
    if (result.ok) {
      accepted.push(draft);
      existing.push(result.fingerprint);
    } else {
      for (const problem of result.problems) reasons.set(problem, (reasons.get(problem) ?? 0) + 1);
    }
  }
  print(`\n${drafts.length} in the file: ${accepted.length} pass, ${drafts.length - accepted.length} fail.`);
  for (const [reason, count] of [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 15)) print(`  ${count} × ${reason}`);

  if (!accepted.length) print('\nNothing to add.');
  else if (await askToContinue(`\nAdd ${accepted.length} conversations to ${database}?`)) {
    // A thread whose subject or opening is already in the library is skipped by the unique index, not added twice.
    const { count: added } = await db.warmupConversation.createMany({
      data: accepted.map((draft) => ({ ...draft, ...threadKeys(draft), checked: true, usedCount: 0 })),
      skipDuplicates: true,
    });
    print(`Added ${added}; ${accepted.length - added} were already in the library.`);
  } else print('Nothing was changed.');
} finally {
  await db.$disconnect();
}
