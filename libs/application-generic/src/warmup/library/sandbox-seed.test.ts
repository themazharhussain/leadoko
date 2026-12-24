import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkConversation, type DraftConversation } from './check-conversation.js';

// The sandbox's starter threads go through the very checks the import script runs, so a hand-edited thread that
// would be rejected at import never sits in the repo looking usable.

const seeds = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../../../apps/api/sandbox/conversations.json'), 'utf8')
) as DraftConversation[];

describe('sandbox conversation seeds', () => {
  it('holds a usable number of threads', () => {
    expect(seeds.length).toBeGreaterThanOrEqual(10);
  });

  it('every thread passes the library checks', () => {
    const fingerprints: string[][] = [];
    for (const [index, draft] of seeds.entries()) {
      const result = checkConversation(draft, fingerprints);
      expect(result.problems, `thread ${index} (${draft.turns[0]?.subject})`).toEqual([]);
      fingerprints.push(result.fingerprint);
    }
  });
});
