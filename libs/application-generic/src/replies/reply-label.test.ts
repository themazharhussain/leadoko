import { describe, expect, it } from 'vitest';
import { REPLY_AI_MAX_CHARS, REPLY_AI_MIN_CONFIDENCE } from './limits.js';
import { buildReplyPrompt, labelFromVerdict, maskedReply, parseReplyVerdict, ruleLabel } from './reply-label.js';

describe('ruleLabel', () => {
  it('labels a reply that only asks to stop as opted out', () => {
    expect(ruleLabel('Please remove me from your list. Thanks, Sam')).toBe('opted_out');
    expect(ruleLabel('STOP')).toBe('opted_out');
  });

  it('leaves any reply with other words for a reader', () => {
    expect(ruleLabel('Sounds interesting, can we talk on Thursday?')).toBeNull();
    expect(ruleLabel('Remove me, but first tell me who gave you my email')).toBeNull();
    expect(ruleLabel(undefined)).toBeNull();
  });
});

describe('maskedReply', () => {
  it('hides email addresses and trims to the cap', () => {
    expect(maskedReply('  Talk to jane.doe@acme.co.uk instead  ')).toBe('Talk to <address> instead');
    expect(maskedReply('a'.repeat(REPLY_AI_MAX_CHARS + 50))).toHaveLength(REPLY_AI_MAX_CHARS);
  });
});

describe('buildReplyPrompt', () => {
  it('offers the four labels Claude may choose, never opted_out', () => {
    const prompt = buildReplyPrompt('Yes, call me');
    for (const label of ['interested', 'later', 'not_interested', 'other'])
      expect(prompt.system).toContain(`- ${label}:`);
    expect(prompt.system).not.toContain('opted_out');
    expect(prompt.user).toBe('<reply>\nYes, call me\n</reply>');
  });
});

describe('parseReplyVerdict', () => {
  it('reads a well-formed answer', () => {
    expect(parseReplyVerdict('{"label":"interested","confidence":0.92}')).toEqual({
      label: 'interested',
      confidence: 0.92,
    });
  });

  it('refuses anything else, including a label Claude may not choose', () => {
    expect(parseReplyVerdict(null)).toBeNull();
    expect(parseReplyVerdict('not json')).toBeNull();
    expect(parseReplyVerdict('{"label":"opted_out","confidence":1}')).toBeNull();
    expect(parseReplyVerdict('{"label":"interested","confidence":3}')).toBeNull();
  });
});

describe('labelFromVerdict', () => {
  it('keeps a confident label', () => {
    expect(labelFromVerdict({ label: 'not_interested', confidence: REPLY_AI_MIN_CONFIDENCE })).toBe('not_interested');
  });

  it('turns an unsure answer into other, so nobody is told a person said no on a guess', () => {
    expect(labelFromVerdict({ label: 'not_interested', confidence: REPLY_AI_MIN_CONFIDENCE - 0.01 })).toBe('other');
  });

  it('gives nothing for no answer', () => {
    expect(labelFromVerdict(null)).toBeNull();
  });
});
