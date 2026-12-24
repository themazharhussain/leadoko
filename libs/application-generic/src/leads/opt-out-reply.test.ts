import { describe, expect, it } from 'vitest';
import { isOptOutOnly, isUnsubscribeSubject } from './opt-out-reply.js';

describe('isOptOutOnly', () => {
  it.each([
    'STOP',
    'Stop.',
    'unsubscribe',
    'Remove me',
    'Please remove me from your list. Kind regards, Jane Smith',
    'Stop please. Thanks, Jane',
    "Don't email me again",
    'Please take me off your list. Cheers Tom Sent from my iPhone',
    'Unsubscribe Get Outlook for iOS',
    'No thanks, please remove me.',
    'Not interested. Please take me off your list.',
    'Hi, please stop emailing me. Thanks',
    'Remove me, not interested',
    'Please delete my details',
    'Opt-out',
    'Leave me alone',
    'I do not wish to be contacted. Regards, Sam',
    'Stop sending me these emails!',
    'Please remove us from your list. Many thanks, Acme Ltd',
    'GDPR - please remove me',
  ])('opts out: %s', (reply) => {
    expect(isOptOutOnly(reply)).toBe(true);
  });

  it.each([
    'Stop sending these, but can you call me about pricing?',
    'Not now, maybe next year',
    'Thanks, interested! Can we talk on Monday?',
    'Stop by our office next week and we can chat',
    'Remove the old address and use jane@acme.com instead',
    'STOP 07700 900123',
    'Please stop. We already use another supplier who does this for us',
    'Hi, who is this?',
    'Not interested',
    'No',
    'No thanks, but my colleague might be. Try sam@acme.com',
    'Please remove me from the meeting invite and add Tom instead',
    '',
  ])('keeps as a conversation: %s', (reply) => {
    expect(isOptOutOnly(reply)).toBe(false);
  });

  it('is false with no reply text at all', () => {
    expect(isOptOutOnly(undefined)).toBe(false);
  });
});

describe('isUnsubscribeSubject', () => {
  it("knows a mail app's Unsubscribe button email by its subject", () => {
    expect(['unsubscribe', 'Unsubscribe', 'Re: unsubscribe', 'opt out'].map(isUnsubscribeSubject)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(
      ['Re: A quick idea for Acme', 'How do I unsubscribe from your newsletter?'].map(isUnsubscribeSubject)
    ).toEqual([false, false]);
  });
});
