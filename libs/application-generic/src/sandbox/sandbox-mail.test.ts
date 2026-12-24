import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyBounce } from '../reading/bounce-cause.js';
import { idsInBounce } from '../reading/excerpt.js';
import { parseHeaderBlock, toInboundHeaders } from '../reading/headers.js';
import { isBounce } from '../reading/relevance.js';
import { checkConversation, type DraftConversation } from '../warmup/library/check-conversation.js';
import {
  isSandboxAddress,
  SANDBOX_CLIENTS,
  SANDBOX_SEEDS,
  sandboxBounceFor,
  sandboxBounceMessage,
  sandboxFolderFor,
} from './sandbox-mail.js';

describe('sandbox mail', () => {
  it('knows its own fake addresses and nothing real', () => {
    expect(isSandboxAddress('amelia.hart@sunrise.test')).toBe(true);
    expect(isSandboxAddress('ryan.cole@yahoo-seeds.test')).toBe(true);
    expect(isSandboxAddress('someone@gmail.com')).toBe(false);
    expect(isSandboxAddress('someone@test.com')).toBe(false);
    for (const mailbox of [...SANDBOX_CLIENTS, ...SANDBOX_SEEDS]) expect(isSandboxAddress(mailbox.address)).toBe(true);
  });

  it('files the same message the same way every time, and client inboxes never in Junk', () => {
    const seed = 'ryan.cole@yahoo-seeds.test';
    expect(sandboxFolderFor(seed, '<a@x>')).toBe(sandboxFolderFor(seed, '<a@x>'));
    for (let n = 0; n < 200; n += 1) expect(sandboxFolderFor('amelia.hart@sunrise.test', `<${n}@x>`)).toBe('INBOX');
  });

  it("sends roughly each seed's share to Junk", () => {
    const seed = 'ryan.cole@yahoo-seeds.test';
    const junk = Array.from({ length: 2000 }, (_, n) => sandboxFolderFor(seed, `<${n}@x>`)).filter(
      (folder) => folder === 'Junk'
    ).length;
    expect(junk / 2000).toBeGreaterThan(0.15);
    expect(junk / 2000).toBeLessThan(0.25);
  });

  it('ships a conversation library that passes every library check', () => {
    const drafts = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../../../apps/api/sandbox/conversations.json'), 'utf8')
    ) as DraftConversation[];
    const existing: string[][] = [];
    for (const draft of drafts) {
      const result = checkConversation(draft, existing);
      expect(result.problems, draft.turns[0]?.subject).toEqual([]);
      existing.push(result.fingerprint);
    }
  });

  it('puts every recipient through the --junk share when one is given', () => {
    const junk = Array.from({ length: 1000 }, (_, n) =>
      sandboxFolderFor('amelia.hart@sunrise.test', `<${n}@x>`, { junkShare: 0.5 })
    ).filter((folder) => folder === 'Junk').length;
    expect(junk).toBeGreaterThan(400);
    expect(junk).toBeLessThan(600);
  });

  it('bounces nothing unless asked, and roughly the --bounce share when asked', () => {
    expect(sandboxBounceFor('hannah.price@gmail-seeds.test', '<a@x>')).toBeNull();
    const bounced = Array.from({ length: 1000 }, (_, n) =>
      sandboxBounceFor('hannah.price@gmail-seeds.test', `<${n}@x>`, { bounceShare: 0.1 })
    ).filter(Boolean).length;
    expect(bounced).toBeGreaterThan(60);
    expect(bounced).toBeLessThan(140);
  });

  it.each(['reputation_block', 'recipient_invalid'] as const)(
    'writes a %s bounce that Leadoko reads as a bounce of the original, with that cause',
    (why) => {
      const raw = sandboxBounceMessage({
        sender: 'amelia.hart@sunrise.test',
        recipient: 'hannah.price@gmail-seeds.test',
        messageId: '<orig-1@sunrise.test>',
        subject: 'Thursday catch-up',
        why,
        at: new Date('2026-11-02T12:00:00Z'),
      });
      const headerBlock = raw.split('\r\n\r\n')[0] ?? '';
      expect(isBounce(toInboundHeaders(parseHeaderBlock(headerBlock)))).toBe(true);
      expect(idsInBounce(raw)).toContain('<orig-1@sunrise.test>');
      expect(classifyBounce(raw)).toBe(why);
    }
  );
});
