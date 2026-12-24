import { describe, expect, it } from 'vitest';
import { checkedAdmin } from './google-admin-signin.js';

const signedIn = { email: 'Sam@Acme.com', email_verified: true, hd: 'acme.com', nonce: 'n1' };

describe('checkedAdmin', () => {
  it('returns the verified address and the Workspace domain it belongs to', () => {
    expect(checkedAdmin(signedIn, 'n1')).toEqual({ email: 'sam@acme.com', domain: 'acme.com' });
    expect(checkedAdmin(signedIn, 'n1', 'acme.com')).toEqual({ email: 'sam@acme.com', domain: 'acme.com' });
  });

  it('refuses a token that was not made for this sign-in', () => {
    expect(() => checkedAdmin({ ...signedIn, nonce: 'other' }, 'n1')).toThrow(/expired/);
    expect(() => checkedAdmin(undefined, 'n1')).toThrow(/expired/);
  });

  it('asks for a Workspace account when someone signs in with personal Gmail', () => {
    const personal = { email: 'sam@gmail.com', email_verified: true, nonce: 'n1' };
    expect(() => checkedAdmin(personal, 'n1')).toThrow(/Google Workspace account/);
    expect(() => checkedAdmin({ ...signedIn, email: 'sam@other.com' }, 'n1')).toThrow(/Google Workspace account/);
  });

  it('refuses an unconfirmed address, or another domain when signing in again for a connection', () => {
    expect(() => checkedAdmin({ ...signedIn, email_verified: false }, 'n1')).toThrow(/super admin/);
    expect(() => checkedAdmin(signedIn, 'n1', 'other.com')).toThrow('sam@acme.com is not an account on other.com.');
  });
});
