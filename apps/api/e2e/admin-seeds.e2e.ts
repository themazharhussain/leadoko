import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/admin.md, Seed accounts: a super admin connects Leadoko's own Google seed inboxes through delegation. The
// routes are super_admin only (a customer gets the same 404 as a missing page) and validate their input. The connect
// itself reaches Google, so it is exercised against a real tenant, not here; this proves the guard, validation and
// wiring.

let api: TestApi;
let staff: Client;
let customer: Client;

beforeAll(async () => {
  api = await startTestApi();
  customer = await signIn(api, 'seedcust@example.com', 'Seed Customer');
  staff = await signIn(api, 'seedstaff@example.com', 'Seed Staff');
  await testDb(api).user.updateMany({ where: { email: 'seedstaff@example.com' }, data: { role: 'super_admin' } });
});

afterAll(async () => {
  await api?.app.close();
});

describe('Admin seed accounts', () => {
  it('is super_admin only: a customer sees the same 404 as a missing page', async () => {
    expect((await customer.get('/admin/seeds')).status).toBe(404);
    expect((await customer.post('/admin/seeds/available', { domain: 'x.com', adminEmail: 'a@x.com' })).status).toBe(
      404
    );
    expect((await customer.post('/admin/seeds/connect', { domain: 'x.com', addresses: ['a@x.com'] })).status).toBe(404);
    expect((await customer.put('/admin/seeds/507f1f77bcf86cd799439011/paused', { paused: true })).status).toBe(404);
  });

  it('lists seeds for staff with the Google Admin setup details', async () => {
    const reply = (await staff.get('/admin/seeds')).json;
    expect(Array.isArray(reply.seeds)).toBe(true);
    expect(reply.setup.scopes).toContain('gmail.modify');
    expect(reply.setup).toHaveProperty('clientId');
  });

  it('validates the body', async () => {
    expect(
      (await staff.post('/admin/seeds/available', { domain: 'not a domain', adminEmail: 'a@x.com' })).json.code
    ).toBe('VALIDATION_FAILED');
    expect(
      (await staff.post('/admin/seeds/available', { domain: 'x.com', adminEmail: 'not-an-email' })).json.code
    ).toBe('VALIDATION_FAILED');
    expect((await staff.post('/admin/seeds/connect', { domain: 'x.com', addresses: [] })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect((await staff.post('/admin/seeds/connect', { domain: 'x.com', addresses: ['nope'] })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect((await staff.put('/admin/seeds/not-an-id/paused', { paused: true })).status).toBe(404);
    expect((await staff.put('/admin/seeds/507f1f77bcf86cd799439011/paused', { paused: 'yes' })).json.code).toBe(
      'VALIDATION_FAILED'
    );
    expect((await staff.put('/admin/seeds/507f1f77bcf86cd799439011/paused', { paused: true })).status).toBe(404);
  });
});
