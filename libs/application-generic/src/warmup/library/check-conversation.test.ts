import { describe, expect, it } from 'vitest';
import { checkConversation, type DraftConversation, signsItself, threadKeys } from './check-conversation.js';

const T1 = {
  subject: 'Thursday team lunch',
  body: 'Hi Priya, are we still on for lunch on Thursday? I thought the place by the station might be easier for everyone, and they can usually fit a table of eight.',
};
const T2 = {
  subject: 'Thursday team lunch',
  body: 'Yes, still on. The station place works for me, though Tom finishes at half twelve so could we book for quarter to one instead?',
};
const T3 = {
  subject: 'Thursday team lunch',
  body: 'Quarter to one is fine. I will ring them this afternoon and let everyone know once the table is sorted. Thanks for checking with Tom.',
};
const good: DraftConversation = { topic: 'general', turns: [T1, T2, T3] };
const withTurn = (index: number, body: string): DraftConversation => ({
  ...good,
  turns: good.turns.map((turn, i) => (i === index ? { ...turn, body } : turn)),
});

describe('checkConversation', () => {
  it('passes a natural, self-contained British conversation', () => {
    const result = checkConversation(good);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.fingerprint.length).toBeGreaterThan(20);
  });

  it('refuses a fake reply subject, "!!" and shouting', () => {
    expect(
      checkConversation({ ...good, turns: [{ ...T1, subject: 'Re: lunch' }, ...good.turns.slice(1)] }).problems
    ).toContain('first subject pretends to be a reply');
    expect(checkConversation(withTurn(1, `${T2.body} See you there!!`)).problems).toContain('contains "!!"');
    expect(checkConversation(withTurn(1, `${T2.body} This is VERY IMPORTANT.`)).ok).toBe(false);
    expect(checkConversation(withTurn(1, `${T2.body} I spoke to HMRC and HR about it.`)).ok).toBe(true);
  });

  it('refuses three or more spam words, but not one or two', () => {
    expect(checkConversation(withTurn(2, `${T3.body} There is a free coffee offer.`)).ok).toBe(true);
    expect(checkConversation(withTurn(2, `${T3.body} Free coffee offer, a great deal.`)).ok).toBe(false);
  });

  it('refuses a time-of-day greeting in any message', () => {
    for (const greeting of ['Morning, yes still on.', 'Good evening, that works.', 'Afternoon, sounds good.']) {
      expect([greeting, checkConversation(withTurn(1, greeting)).problems]).toEqual([
        greeting,
        expect.arrayContaining(['message 2 greets with a time of day']),
      ]);
    }
    expect(checkConversation(withTurn(1, 'Yes, still on, that works.')).ok).toBe(true);
  });

  it('refuses American spelling', () => {
    expect(checkConversation(withTurn(0, `${T1.body} My favorite is the corner table.`)).problems).toContain(
      'American spelling: favorite'
    );
  });

  it('refuses links, addresses, phone numbers, money and invented orders or invoices', () => {
    for (const extra of [
      'Details at https://example.com today.',
      'Email me at sam@example.com today.',
      'Call me on 07700 900123 today.',
      'It came to £45 in the end.',
      'Please check invoice number 4471 for me.',
      'The order number is on the box.',
    ]) {
      expect([extra, checkConversation(withTurn(1, `${T2.body} ${extra}`)).ok]).toEqual([extra, false]);
    }
  });

  it('needs a known topic, 2 to 6 messages and sensible lengths', () => {
    expect(checkConversation({ ...good, topic: 'crypto' }).ok).toBe(false);
    expect(checkConversation({ ...good, turns: good.turns.slice(0, 1) }).ok).toBe(false);
    // Short replies are real mail; one word is too little, an essay too much.
    expect(checkConversation(withTurn(1, 'Yes fine.')).ok).toBe(true);
    expect(checkConversation(withTurn(1, 'Yes.')).problems).toContain('message 2 has 1 words');
    expect(checkConversation(withTurn(1, 'word '.repeat(181))).problems).toContain('message 2 has 181 words');
  });

  it('wants the last message to close, one subject, and at most one "!" a message', () => {
    expect(checkConversation(withTurn(2, `${T3.body} Shall we?`)).problems).toContain(
      'the last message asks something; it should close'
    );
    expect(checkConversation(withTurn(1, `${T2.body} Shall we?`)).ok).toBe(true);
    const moved = { ...good, turns: good.turns.map((t, i) => (i === 1 ? { ...t, subject: 'Lunch' } : t)) };
    expect(checkConversation(moved).problems).toContain('messages change subject');
    expect(checkConversation(withTurn(1, `${T2.body} Great! See you!`)).problems).toContain('more than one "!"');
    expect(checkConversation(withTurn(1, `${T2.body} Great, see you!`)).ok).toBe(true);
  });

  it.each([
    'This is just a test email.',
    'Part of the warm-up, ignore it.',
    'It is a hypothetical plan anyway.',
    'An automated reminder went out.',
  ])('refuses wording that gives the thread away: %s', (extra) => {
    expect(checkConversation(withTurn(1, `${T2.body} ${extra}`)).problems).toContain(
      'describes itself as made up or a warm-up'
    );
  });

  it('refuses a near copy of a conversation already in the library', () => {
    const first = checkConversation(good);
    const copy = checkConversation(withTurn(2, `${T3.body} Cheers.`), [first.fingerprint]);
    expect(copy.problems).toContain('too like another');
  });
});

describe('threadKeys', () => {
  it('compares subjects and openings ignoring case and spacing', () => {
    const shouted = { ...good, turns: [{ subject: ' THURSDAY  team lunch', body: `  ${T1.body.toUpperCase()} ` }] };
    expect(threadKeys(shouted)).toEqual(threadKeys(good));
  });
});

describe('signsItself', () => {
  it.each([
    ['a sign-off and a name', 'See you after lunch.\n\nKind regards,\nDebbie'],
    ['a name on the sign-off line', 'Moved it now, it is under Templates.\n\nCheers, Sophie'],
    ['an initial', 'Changed it on the planner.\n\nThanks\nS'],
    ['a two-word name', 'Booked for Tuesday.\n\nMany thanks,\nSophie Turner'],
    ['a phone footer', 'Train is cancelled, in by half ten.\n\nSent from my iPhone'],
  ])('rejects %s, since the sender name is added when sent', (_case, body) => {
    expect(signsItself(body)).toBe(true);
  });

  it.each([
    ['a bare sign-off', 'See you after lunch.\n\nThanks,'],
    ['a sentence starting with thanks', 'Thanks for sorting the room for Tuesday'],
    ['an ordinary last line', 'Thursday is fine, I will come and find you after lunch.'],
    ['a sign-off on its own', 'Speak soon'],
  ])('allows %s', (_case, body) => {
    expect(signsItself(body)).toBe(false);
  });
});
