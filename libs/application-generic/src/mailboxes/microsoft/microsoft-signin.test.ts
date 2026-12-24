import { describe, expect, it } from 'vitest';
import { tenantFromIssuer } from './microsoft-org.js';
import { createPkce, microsoftReason, missingScopes, signInErrorKind, signInUrl } from './microsoft-signin.js';

const app = {
  clientId: 'client-1',
  clientSecret: 'secret',
  tenant: 'common',
  redirectUri: 'http://localhost:3001/mailboxes/microsoft/callback',
};

describe('signInUrl', () => {
  it('asks for exactly our permissions, with PKCE and the state', () => {
    const url = new URL(signInUrl(app, 'state-1', 'challenge-1'));

    expect(url.pathname).toBe('/common/oauth2/v2.0/authorize');
    expect(url.searchParams.get('scope')).toBe(
      'offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/User.Read'
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('prompt')).toBe('select_account');
  });

  it('pre-fills the address when reconnecting', () => {
    const url = new URL(signInUrl(app, 's', 'c', 'anna@acme.com'));

    expect(url.searchParams.get('login_hint')).toBe('anna@acme.com');
    expect(url.searchParams.get('prompt')).toBeNull();
  });
});

describe('createPkce', () => {
  it('makes a new secret every time', () => {
    expect(createPkce().verifier).not.toBe(createPkce().verifier);
  });
});

describe('missingScopes', () => {
  it('names the permissions that were unticked', () => {
    expect(missingScopes('https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/User.Read')).toEqual([
      'Mail.ReadWrite',
    ]);
    expect(missingScopes('Mail.Send Mail.ReadWrite User.Read openid profile')).toEqual([]);
  });
});

describe('signInErrorKind', () => {
  it('recognises Microsoft telling us an admin must approve', () => {
    expect(signInErrorKind('access_denied', 'AADSTS65001: The user or administrator has not consented')).toBe('admin');
    expect(signInErrorKind('access_denied', 'AADSTS90094: Admin consent is required')).toBe('admin');
  });

  it('calls Cancel or declining a cancel, not missing permissions', () => {
    expect(signInErrorKind('access_denied', 'AADSTS65004: User declined to consent to access the app.', 'cancel')).toBe(
      'cancelled'
    );
    expect(signInErrorKind('access_denied', 'The user cancelled')).toBe('cancelled');
  });

  it('treats any other Microsoft error as "start again"', () => {
    expect(signInErrorKind('server_error', 'AADSTS50000: There was an error issuing a token.')).toBe('other');
  });
});

describe('microsoftReason', () => {
  it("keeps Microsoft's code and the first line of its explanation for our logs", () => {
    const reply = { error: 'invalid_grant', error_description: 'AADSTS70008: The code has expired.\r\nTrace ID: 1' };
    expect(microsoftReason(reply)).toBe('invalid_grant: AADSTS70008: The code has expired.');
    expect(microsoftReason({})).toBe('no access token');
  });
});

describe('tenantFromIssuer', () => {
  it('reads the organisation from Microsoft’s own issuer and nothing else', () => {
    const tid = '11111111-1111-1111-1111-111111111111';
    expect(tenantFromIssuer(`https://login.microsoftonline.com/${tid}/v2.0`)).toBe(tid);
    expect(tenantFromIssuer(`https://evil.example/${tid}/v2.0`)).toBeNull();
    expect(tenantFromIssuer(undefined)).toBeNull();
  });
});
