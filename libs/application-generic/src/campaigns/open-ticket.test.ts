import { newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { signOpenTicket, verifyOpenTicket } from './open-ticket.js';

const SECRET = 'a-secret-at-least-thirty-two-characters-long';

describe('open ticket', () => {
  it('round-trips a send id, with or without .gif, and refuses anything else', () => {
    const sendId = newId();
    const ticket = signOpenTicket(sendId, SECRET);
    expect(verifyOpenTicket(ticket, SECRET)).toBe(sendId);
    expect(verifyOpenTicket(`${ticket}.gif`, SECRET)).toBe(sendId);
    expect(verifyOpenTicket(ticket, 'another-secret-at-least-thirty-two-chars')).toBeNull();
    expect(verifyOpenTicket(`${ticket.slice(0, -2)}AA`, SECRET)).toBeNull();
    expect(verifyOpenTicket('not-a-ticket', SECRET)).toBeNull();
    expect(verifyOpenTicket('', SECRET)).toBeNull();
    expect(() => signOpenTicket('nope', SECRET)).toThrow();
  });
});
