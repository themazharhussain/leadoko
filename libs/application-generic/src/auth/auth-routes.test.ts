import { describe, expect, it } from 'vitest';
import { findAuthRoute, isAllowedAuthRoute } from './auth-routes.js';

describe('isAllowedAuthRoute', () => {
  it('allows the sign-in routes we use, whatever the query', () => {
    expect(isAllowedAuthRoute('GET', '/api/v1/auth/magic-link/verify?token=abc&callbackURL=x')).toBe(true);
    expect(isAllowedAuthRoute('get', '/api/v1/auth/get-session')).toBe(true);
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/sign-out/')).toBe(true);
  });

  it('closes everything else Better Auth offers', () => {
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/sign-in/magic-link')).toBe(false);
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/sign-in/social')).toBe(false);
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/sign-up/email')).toBe(false);
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/delete-user')).toBe(false);
    expect(isAllowedAuthRoute('GET', '/api/v1/auth/open-api/generate-schema')).toBe(false);
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/two-factor/disable')).toBe(false);
    expect(isAllowedAuthRoute('POST', '/api/v1/auth/admin/set-role')).toBe(false);
  });

  it('has no authenticator routes: staff sign in with the same emailed link as everyone', () => {
    expect(findAuthRoute('POST', '/api/v1/auth/two-factor/enable')).toBeUndefined();
    expect(findAuthRoute('POST', '/api/v1/auth/two-factor/verify-totp')).toBeUndefined();
  });

  it('needs the right method too', () => {
    expect(isAllowedAuthRoute('GET', '/api/v1/auth/sign-out')).toBe(false);
    expect(isAllowedAuthRoute('DELETE', '/api/v1/auth/get-session')).toBe(false);
  });
});
