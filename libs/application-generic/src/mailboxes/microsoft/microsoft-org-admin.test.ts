import { describe, expect, it } from 'vitest';
import { readOrgAdmin } from './microsoft-org-admin.js';

const TENANT = '11111111-2222-3333-4444-555555555555';
const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10';
const idToken = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

describe('readOrgAdmin', () => {
  it('returns the organisation and address of a Global Administrator', () => {
    expect(
      readOrgAdmin(idToken({ tid: TENANT.toUpperCase(), preferred_username: 'Boss@Acme.com', wids: [GLOBAL_ADMIN] }))
    ).toEqual({ tenantId: TENANT, email: 'boss@acme.com' });
  });

  it('refuses someone with no role that can approve, and a token that sends no roles', () => {
    const helpdesk = idToken({ tid: TENANT, email: 'it@acme.com', wids: ['729827e3-9c14-49f7-bb1b-9608f156bbb8'] });
    expect(() => readOrgAdmin(helpdesk)).toThrow(expect.objectContaining({ code: 'MICROSOFT_ADMIN_NOT_PROVED' }));
    expect(() => readOrgAdmin(idToken({ tid: TENANT, email: 'boss@acme.com' }))).toThrow(
      expect.objectContaining({ code: 'MICROSOFT_ADMIN_NOT_PROVED' })
    );
  });

  it('refuses a sign-in that names no organisation', () => {
    expect(() => readOrgAdmin(idToken({ wids: [GLOBAL_ADMIN] }))).toThrow(
      expect.objectContaining({ code: 'CONNECT_EXPIRED' })
    );
    expect(() => readOrgAdmin('not-a-token')).toThrow(expect.objectContaining({ code: 'CONNECT_EXPIRED' }));
  });
});
