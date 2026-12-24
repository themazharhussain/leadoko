import { describe, expect, it } from 'vitest';
import { threadKeys } from './check-conversation.js';
import {
  OPENING_TAKEN,
  pickThread,
  reasonCounts,
  reasonKey,
  SUBJECT_TAKEN,
  type TakenKeys,
  takeKeys,
} from './pick-thread.js';
import { drawStyle } from './themes.js';

const draw = { ...drawStyle('a'), replies: 2, topic: 'general' as const };

const OPENING = 'Did you ever try that coastal walk you mentioned? Thinking of giving it a go on Saturday.';
const REPLIES = [
  'I did, it was lovely. Start early though, the car park fills up by ten.',
  'Good tip, thanks. Will aim for an early start then.',
];

function nothingTaken(): TakenKeys {
  return { subjects: new Set(), openings: new Set() };
}

describe('pickThread', () => {
  it('uses the first subject the library does not have yet', () => {
    const taken = nothingTaken();
    taken.subjects.add('walking route');
    const picked = pickThread(
      { subjects: ['Walking route', 'Coastal walk plans', 'Saturday walk'], opening: OPENING, replies: REPLIES },
      draw,
      taken,
      []
    );
    expect(picked.ok && picked.draft.turns[0]?.subject).toBe('Coastal walk plans');
  });

  it('gives up only when every subject is taken', () => {
    const taken = nothingTaken();
    taken.subjects.add('walking route').add('coastal walk plans');
    const picked = pickThread(
      { subjects: ['Walking route', '  coastal   walk plans '], opening: OPENING, replies: REPLIES },
      draw,
      taken,
      []
    );
    expect(picked).toEqual({ ok: false, reasons: [SUBJECT_TAKEN] });
  });

  it('still reads a one-subject answer from a batch an older release started', () => {
    const picked = pickThread(
      { subject: 'Walking route', opening: OPENING, replies: REPLIES },
      draw,
      nothingTaken(),
      []
    );
    expect(picked.ok).toBe(true);
  });

  it('refuses an opening the library already has', () => {
    const taken = nothingTaken();
    taken.openings.add(OPENING.toLowerCase());
    const picked = pickThread({ subjects: ['Walking route'], opening: OPENING, replies: REPLIES }, draw, taken, []);
    expect(picked).toEqual({ ok: false, reasons: [OPENING_TAKEN] });
  });

  it('keeps a thread with one reply too many, dropping the extra reply', () => {
    const picked = pickThread(
      { subjects: ['Walking route'], opening: OPENING, replies: [...REPLIES, 'Lovely, enjoy it.'] },
      draw,
      nothingTaken(),
      []
    );
    expect(picked.ok && picked.draft.turns).toHaveLength(3);
  });

  it('passes on the checks’ own reasons', () => {
    const picked = pickThread(
      { subjects: ['Walking route'], opening: OPENING, replies: [REPLIES[0] as string, 'Shall we go together?'] },
      draw,
      nothingTaken(),
      []
    );
    expect(picked.ok ? [] : picked.reasons).toContain('the last message asks something; it should close');
  });
});

describe('takeKeys', () => {
  it('stops a later thread in the same batch repeating a stored one', () => {
    const taken = nothingTaken();
    const first = pickThread({ subjects: ['Walking route'], opening: OPENING, replies: REPLIES }, draw, taken, []);
    if (!first.ok) throw new Error('expected the first thread to pass');
    takeKeys(taken, first.draft);
    expect(taken.subjects.has(threadKeys(first.draft).subjectKey)).toBe(true);
    expect(
      pickThread(
        { subjects: ['Walking route'], opening: 'Another opening entirely, about a bike ride.', replies: REPLIES },
        draw,
        taken,
        []
      )
    ).toEqual({
      ok: false,
      reasons: [SUBJECT_TAKEN],
    });
  });
});

describe('reasonKey and reasonCounts', () => {
  it('folds like problems into one counter, most common first', () => {
    expect(reasonKey('message 3 has 181 words')).toBe('message N has N words');
    expect(reasonKey('American spelling: color, organize')).toBe('American spelling');
    expect(reasonKey('unknown topic "cars"')).toBe('unknown topic ""');
    expect(
      reasonCounts(
        new Map([
          ['a', 1],
          ['b', 5],
        ])
      )
    ).toEqual([
      { reason: 'b', count: 5 },
      { reason: 'a', count: 1 },
    ]);
  });
});
