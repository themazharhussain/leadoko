import { describe, expect, it } from 'vitest';
import { signWarmupTurn } from './sign-off.js';

describe('signWarmupTurn', () => {
  it('puts the name straight under a closing comma, otherwise after a blank line', () => {
    expect(signWarmupTurn('See you then.\n\nThanks,\n', 'Sophie Turner', 's@x.co')).toBe(
      'See you then.\n\nThanks,\nSophie Turner'
    );
    expect(signWarmupTurn('Found it, cheers', 'Sophie Turner', 's@x.co')).toBe('Found it, cheers\n\nSophie Turner');
  });

  it('signs with the address when the mailbox has no name', () => {
    expect(signWarmupTurn('Lifesaver, ta', ' ', 'ops@x.co')).toBe('Lifesaver, ta\n\nops@x.co');
  });
});
