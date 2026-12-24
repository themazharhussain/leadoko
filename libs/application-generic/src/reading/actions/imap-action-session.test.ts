import type { ImapFlow } from 'imapflow';
import { describe, expect, it } from 'vitest';
import { ImapFlowActionSession, RefusalLog } from './imap-action-session.js';

// The imapflow wrapper's own guards: the two commands that could touch more than one message are never sent.

function fakeClient(capabilities: string[], refusals: RefusalLog) {
  const calls: string[] = [];
  const logger = refusals.logger();
  const client = {
    capabilities: new Map(capabilities.map((name) => [name, true])),
    messageMove: async (range: string, destination: string, options: { uid?: boolean }) => {
      calls.push(`move ${range} ${destination} uid=${options.uid}`);
      logger.warn({ err: { responseText: 'NO [CANNOT] Folder is read-only' } });
      return false;
    },
    messageDelete: async (range: string, options: { uid?: boolean }) => {
      calls.push(`delete ${range} uid=${options.uid}`);
      return true;
    },
    messageCopy: async (range: string, destination: string) => {
      calls.push(`copy ${range} ${destination}`);
      return { path: 'Junk', destination, uidMap: new Map([[Number(range), 77]]) };
    },
  };
  return { client: client as unknown as ImapFlow, calls };
}

describe('imapflow action session', () => {
  it('never asks imapflow to MOVE on a server without MOVE (its fallback expunges the whole folder)', async () => {
    const refusals = new RefusalLog();
    const { client, calls } = fakeClient(['UIDPLUS'], refusals);
    const session = new ImapFlowActionSession(client, refusals);

    await expect(session.move(5, 'INBOX')).rejects.toMatchObject({ kind: 'rejected' });
    expect(calls).toEqual([]);
  });

  it('never expunges without UIDPLUS, where EXPUNGE would remove every deleted message', async () => {
    const refusals = new RefusalLog();
    const { client, calls } = fakeClient(['MOVE'], refusals);
    const session = new ImapFlowActionSession(client, refusals);

    await expect(session.expungeUid(5)).rejects.toMatchObject({ kind: 'rejected' });
    expect(calls).toEqual([]);
  });

  it('names one UID in each command and keeps the server words of a refusal', async () => {
    const refusals = new RefusalLog();
    const { client, calls } = fakeClient(['MOVE', 'UIDPLUS'], refusals);
    const session = new ImapFlowActionSession(client, refusals);

    await expect(session.move(5, 'INBOX')).rejects.toMatchObject({
      kind: 'not_sent',
      serverText: 'NO [CANNOT] Folder is read-only',
    });
    expect(await session.copy(5, 'INBOX')).toBe(77);
    await session.expungeUid(5);
    expect(calls).toEqual(['move 5 INBOX uid=true', 'copy 5 INBOX', 'delete 5 uid=true']);
  });
});
