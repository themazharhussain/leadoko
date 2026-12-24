import { GMAIL_SIGNATURE_READER } from '@leadoko/application-generic/mailboxes/signatures/signatures.service';
import type { Prisma } from '@leadoko/dal/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/signature.md: reading, writing, bulk saving and importing a mailbox signature. Gmail is a fake here; the real
// import is checked by hand with a whole-company mailbox.

// Whatever Gmail "has" for each address in this file; missing means Gmail has no signature.
const gmail = new Map<string, string>();
const fakeGmail = async (_keyFile: string, address: string) => gmail.get(address) ?? '';

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;

beforeAll(async () => {
  // The import needs the whole-company setting present; the fake reader never opens the file.
  process.env.GOOGLE_DELEGATION_CLIENT_ID ||= '100000000000000000001';
  process.env.GOOGLE_DELEGATION_KEY_FILE ||= 'unused-by-the-fake.json';
  api = await startTestApi([{ provide: GMAIL_SIGNATURE_READER, useValue: fakeGmail }]);
  anna = await signIn(api, 'anna.sig@example.com', 'Anna Signature');
  ben = await signIn(api, 'ben.sig@example.com', 'Ben Signature');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
});

afterAll(async () => {
  await api?.app.close();
});

async function seedMailbox(address: string, extra: Partial<Prisma.MailboxUncheckedCreateInput> = {}) {
  const created = await testDb(api).mailbox.create({
    data: {
      workspaceId: annaWorkspace,
      address,
      kind: 'client',
      provider: 'google',
      auth: 'app_password',
      status: 'connected',
      ...extra,
    },
  });
  return created.id;
}

describe('GET and PUT /mailboxes/:id/signature', () => {
  it('starts with "Best regards," and the name, then saves what was written, cleaned and filled in', async () => {
    const id = await seedMailbox('sophie.sig@hf-test.co.uk', { displayName: 'Sophie Turner' });

    expect((await anna.get(`/mailboxes/${id}/signature`)).json).toEqual({
      html: '<p>Best regards,</p><p>Sophie Turner</p>',
      text: 'Best regards,\nSophie Turner',
      append: true,
      source: 'default',
      canImport: false,
    });

    const saved = await anna.put(`/mailboxes/${id}/signature`, {
      html: '<p><b>{{sender.fullName}}</b><br>Office Manager</p><script>alert(1)</script><img src="https://x.co/l.png" onerror="x()">',
      append: false,
    });
    expect(saved.json).toEqual({
      html: '<p><b>Sophie Turner</b><br />Office Manager</p><img src="https://x.co/l.png" />',
      text: 'Sophie Turner\nOffice Manager',
      append: false,
      source: 'manual',
      canImport: false,
    });
    expect((await anna.get(`/mailboxes/${id}/signature`)).json).toEqual(saved.json);

    const entries = { workspaceId: annaWorkspace, action: 'mailbox.signature_saved', targetId: id };
    expect(await testDb(api).auditEntry.count({ where: entries })).toBe(1);
  });

  it('refuses a placeholder it cannot fill, an oversized signature, and another workspace', async () => {
    const id = await seedMailbox('tom.sig@hf-test.co.uk');

    const unknown = await anna.put(`/mailboxes/${id}/signature`, { html: '<p>{{contact.firstName}}</p>' });
    expect(unknown.json).toMatchObject({ code: 'SIGNATURE_PLACEHOLDER_UNKNOWN' });
    expect(unknown.json.message).toContain('{{contact.firstName}}');

    const huge = await anna.put(`/mailboxes/${id}/signature`, { html: `<p>${'word '.repeat(5000)}</p>` });
    expect(huge.json.code).toBe('SIGNATURE_TOO_LARGE');

    expect((await ben.get(`/mailboxes/${id}/signature`)).json.code).toBe('NOT_FOUND');
    expect((await ben.put(`/mailboxes/${id}/signature`, { html: '<p>Ben</p>' })).json.code).toBe('NOT_FOUND');
    expect((await anna.get('/mailboxes/not-an-id/signature')).json.code).toBe('NOT_FOUND');
  });
});

describe('PUT /mailboxes/signatures', () => {
  it('saves one signature to many inboxes, each with its own name, and never touches another workspace', async () => {
    const first = await seedMailbox('one.sig@bulk-test.co.uk', { displayName: 'Priya Shah' });
    const second = await seedMailbox('two.sig@bulk-test.co.uk');
    const html = '<p>{{sender.firstName}}</p><p>{{sender.email}}</p>';

    expect((await anna.put('/mailboxes/signatures', { html, ids: [first, second] })).json).toEqual({ count: 2 });
    expect((await anna.get(`/mailboxes/${first}/signature`)).json.text).toBe('Priya\none.sig@bulk-test.co.uk');
    // No name: the first-name line is empty, so only the address is left.
    expect((await anna.get(`/mailboxes/${second}/signature`)).json.text).toBe('two.sig@bulk-test.co.uk');

    expect((await ben.put('/mailboxes/signatures', { html: '<p>Ben</p>', ids: [first] })).json).toEqual({ count: 0 });
    expect((await anna.get(`/mailboxes/${first}/signature`)).json.text).toBe('Priya\none.sig@bulk-test.co.uk');
  });

  it('saves to every inbox matching a filter, and keeps each one’s on/off choice', async () => {
    const off = await seedMailbox('off.sig@filter-test.co.uk', { status: 'paused' });
    await anna.put(`/mailboxes/${off}/signature`, { html: '<p>Old</p>', append: false });

    const reply = await anna.put('/mailboxes/signatures', {
      html: '<p>New</p>',
      filter: { status: 'paused', search: 'filter-test' },
    });
    expect(reply.json).toEqual({ count: 1 });
    expect((await anna.get(`/mailboxes/${off}/signature`)).json).toMatchObject({ text: 'New', append: false });
  });
});

describe('POST /mailboxes/:id/signature/import', () => {
  it('brings in the Gmail signature for a whole-company inbox, and never replaces one with nothing', async () => {
    const id = await seedMailbox('lee.sig@company-test.co.uk', { auth: 'delegation' });
    gmail.set('lee.sig@company-test.co.uk', '<div dir="ltr"><b>Lee Grant</b><br>Finance</div>');

    const imported = await anna.post(`/mailboxes/${id}/signature/import`);
    expect(imported.json).toMatchObject({
      result: 'imported',
      signature: { html: '<div><b>Lee Grant</b><br />Finance</div>', text: 'Lee Grant\nFinance', source: 'provider' },
    });
    expect(imported.json.signature.importedAt).toEqual(expect.any(String));

    await anna.put(`/mailboxes/${id}/signature`, { html: '<p>Written here</p>' });
    gmail.set('lee.sig@company-test.co.uk', '  ');
    const empty = await anna.post(`/mailboxes/${id}/signature/import`);
    expect(empty.json).toMatchObject({ result: 'empty', signature: { text: 'Written here', source: 'manual' } });
  });

  it('refuses inboxes that cannot reach Gmail settings', async () => {
    const id = await seedMailbox('app.sig@company-test.co.uk');
    expect((await anna.post(`/mailboxes/${id}/signature/import`)).json.code).toBe('SIGNATURE_IMPORT_UNSUPPORTED');
    expect((await anna.get(`/mailboxes/${id}/signature`)).json.canImport).toBe(false);
  });
});
