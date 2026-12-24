import { describe, expect, it } from 'vitest';
import { checkConversation } from './check-conversation.js';
import { drawStyle } from './themes.js';
import { subjectOptions, toDraft, writeRequest, writtenAnswer, writtenThread } from './write-prompt.js';

const draw = { ...drawStyle('a'), replies: 2, topic: 'general' as const };

describe('writeRequest and toDraft', () => {
  it('asks for the drawn style and the exact number of replies', () => {
    const text = writeRequest(draw);
    expect(text).toContain(`Pitch scenario: ${draw.theme}.`);
    expect(text).toContain(`Tone: ${draw.tone}.`);
    expect(text).toContain('exactly 2 replies');
    expect(text).toContain('5 subject lines');
    expect(text).toContain('no question mark');
    expect(writeRequest({ ...draw, replies: 1 })).toContain('exactly 1 reply,');
  });

  it('turns Claude’s thread into library messages under one subject, ready for our checks', () => {
    const thread = writtenAnswer.parse({
      subjects: [' Walking route at the weekend ', 'Coastal walk'],
      opening: 'Did you ever try that coastal walk you mentioned? Thinking of giving it a go on Saturday.',
      replies: [
        'I did, it was lovely. Start early though, the car park fills up by ten.',
        'Good tip, thanks. Will aim for an early start then.',
      ],
    });
    const draft = toDraft(thread, draw);
    expect(draft.turns).toHaveLength(3);
    expect(new Set(draft.turns.map((t) => t.subject))).toEqual(new Set(['Walking route at the weekend']));
    expect(checkConversation(draft).problems).toEqual([]);
  });

  it('rejects output that is not the agreed shape', () => {
    expect(writtenAnswer.safeParse({ subject: 'x', opening: 'y' }).success).toBe(false);
  });

  it('asks Claude for a list of subjects, and reads back the older one-subject answer too', () => {
    expect(writtenThread.safeParse({ subject: 'x', opening: 'y', replies: [] }).success).toBe(false);
    expect(writtenAnswer.safeParse({ subject: 'x', opening: 'y', replies: [] }).success).toBe(true);
  });

  it('offers each usable subject once, in Claude’s order', () => {
    expect(
      subjectOptions({
        subjects: ['Re: Notes', ' Notes ', 'notes', '', 'Plans', 'A', 'B', 'C', 'D'],
        opening: '',
        replies: [],
      })
    ).toEqual(['Notes', 'Plans', 'A', 'B', 'C']);
  });
});
