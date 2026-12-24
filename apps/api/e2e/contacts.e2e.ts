import { SuppressionsService } from '@leadoko/application-generic/leads/suppressions.service';
import { MX_LOOKUP } from '@leadoko/application-generic/mailboxes/domains/mail-provider-lookup.service';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn, testDb } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/contacts.md: contacts across campaigns, the two kinds of import, the CSV download and do not contact,
// against the test database. DNS is a fake here, so nothing is looked up.

// Every domain has Google mail, except two: one with no mail server at all, and one whose DNS cannot answer now.
const fakeMx = async (domain: string) => {
  if (domain === 'nomailserver.co.uk') return { hosts: [], transient: false };
  if (domain === 'dnshiccup.co.uk') return { hosts: [], transient: true };
  return { hosts: ['aspmx.l.google.com'], transient: false };
};

let api: TestApi;
let anna: Client;
let ben: Client;
let annaWorkspace: string;
let campaignId: string;

const steps = [{ subject: 'Quick one, {{firstName}}', body: 'Hi {{firstName}}, worth a chat?', offsetDays: 0 }];

beforeAll(async () => {
  api = await startTestApi([{ provide: MX_LOOKUP, useValue: fakeMx }]);
  anna = await signIn(api, 'anna.contacts@example.com', 'Anna Contacts');
  ben = await signIn(api, 'ben.contacts@example.com', 'Ben Contacts');
  annaWorkspace = (await anna.get('/workspaces/current')).json.id;
  campaignId = (await anna.post('/campaigns', { name: 'Gyms in Leeds', steps })).json.id;
});

afterAll(async () => {
  await api?.app.close();
});

describe('contacts', () => {
  it('starts empty, then shows the people added to a campaign, one per address, with counts and a campaign name', async () => {
    const empty = await anna.get('/contacts');
    expect(empty.json).toMatchObject({ items: [], nextCursor: null });
    expect(empty.json.counts.all).toBe(0);

    const imported = await anna.post('/contacts/import', {
      kind: 'email',
      campaignId,
      lines: ['Jane@Acme.com', 'tom@bolt.co.uk', 'Jane Smith', 'jane@acme.com'],
    });
    expect(imported.json).toEqual({ added: 2, alreadyThere: 1, skipped: 0, invalid: 1 });

    const list = await anna.get('/contacts');
    expect(list.json.items).toHaveLength(2);
    expect(list.json.items.map((c: { email: string }) => c.email).sort()).toEqual(['jane@acme.com', 'tom@bolt.co.uk']);
    expect(list.json.items[0]).toMatchObject({
      org: expect.any(String),
      campaign: { id: campaignId, name: 'Gyms in Leeds' },
      state: 'waiting',
      doNotContact: false,
    });
    expect(list.json.counts).toMatchObject({ all: 2, waiting: 2, emailed: 0 });
  });

  it('is the same person across campaigns, filtered by state, campaign and search', async () => {
    const other = (await anna.post('/campaigns', { name: 'Gyms in York', steps })).json.id;
    await anna.post(`/campaigns/${other}/leads/import`, { csv: 'email,first name\njane@acme.com,Jane' });
    expect((await anna.get('/contacts')).json.items).toHaveLength(2);
    expect((await anna.get(`/contacts?campaign=${other}`)).json.items.map((c: { name: string }) => c.name)).toEqual([
      'Jane',
    ]);
    expect((await anna.get('/contacts?status=replied')).json.items).toEqual([]);
    expect((await anna.get('/contacts?search=bolt')).json.items.map((c: { email: string }) => c.email)).toEqual([
      'tom@bolt.co.uk',
    ]);
  });

  it('is "opened" once a person opened an email and nobody replied, and the filter and counts follow', async () => {
    const leads = testDb(api).lead;
    const workspaceId = annaWorkspace;
    await leads.updateMany({
      where: { workspaceId, email: 'tom@bolt.co.uk' },
      data: { status: 'active', openedAt: new Date(), openCount: 1 },
    });
    const opened = await anna.get('/contacts?status=opened');
    expect(opened.json.items.map((c: { email: string; state: string }) => [c.email, c.state])).toEqual([
      ['tom@bolt.co.uk', 'opened'],
    ]);
    expect(opened.json.counts).toMatchObject({ opened: 1, emailed: 0 });
    expect((await anna.get('/contacts?status=emailed')).json.items).toEqual([]);

    await leads.updateMany({ where: { workspaceId, email: 'tom@bolt.co.uk' }, data: { status: 'replied' } });
    expect((await anna.get('/contacts?status=opened')).json.items).toEqual([]);
    expect((await anna.get('/contacts?status=replied')).json.items[0].state).toBe('replied');
    await leads.updateMany({
      where: { workspaceId, email: 'tom@bolt.co.uk' },
      data: { status: 'queued', openedAt: null },
    });
  });

  it('keeps names, job titles and companies from a dropped spreadsheet, in the sample columns', async () => {
    const campaign = (await anna.post('/campaigns', { name: 'Florists in Bath', steps })).json.id;
    const csv = [
      'Email,First name,Last name,Job title,Company,Website',
      'ruth@bloom.co.uk,Ruth,Hale,Owner,Bloom Ltd,bloom.co.uk',
      'not an address,Sam,Lee,Manager,Petal Co,petal.co.uk',
    ].join('\n');
    const imported = await anna.post('/contacts/import', { kind: 'email-csv', campaignId: campaign, csv });
    expect(imported.json).toEqual({ added: 1, alreadyThere: 0, skipped: 0, invalid: 1 });
    const added = (await anna.get(`/contacts?campaign=${campaign}`)).json.items;
    expect(added).toEqual([
      expect.objectContaining({ email: 'ruth@bloom.co.uk', name: 'Ruth Hale', role: 'Owner', org: 'Bloom Ltd' }),
    ]);
    // A sheet with no Email column adds nobody, and says every row was not an address.
    const noEmail = await anna.post('/contacts/import', { kind: 'email-csv', campaignId: campaign, csv: 'Name\nRuth' });
    expect(noEmail.json).toMatchObject({ added: 0, invalid: 1 });
  });

  it('leaves out sample addresses and websites with no mail server, but never on a DNS hiccup', async () => {
    const campaign = (await anna.post('/campaigns', { name: 'Bakeries in Bristol', steps })).json.id;
    const csv = [
      'Email,First name',
      'anna@yourcompany.com,Anna',
      'jane@example.co.uk,Jane',
      'kim@nomailserver.co.uk,Kim',
      'lee@dnshiccup.co.uk,Lee',
      'max@crust.co.uk,Max',
    ].join('\n');
    const imported = await anna.post('/contacts/import', { kind: 'email-csv', campaignId: campaign, csv });
    expect(imported.json).toEqual({ added: 2, alreadyThere: 0, skipped: 0, invalid: 3 });
    const emails = (await anna.get(`/contacts?campaign=${campaign}`)).json.items.map((c: { email: string }) => c.email);
    expect(emails.sort()).toEqual(['lee@dnshiccup.co.uk', 'max@crust.co.uk']);
  });

  it('removes someone not emailed yet from every campaign, lets them be added again, and keeps anyone emailed', async () => {
    const leads = testDb(api).lead;
    const first = (await anna.post('/campaigns', { name: 'Cafes in Bath', steps })).json.id;
    const second = (await anna.post('/campaigns', { name: 'Cafes in Wells', steps })).json.id;
    for (const campaign of [first, second]) {
      await anna.post('/contacts/import', { kind: 'email', campaignId: campaign, lines: ['nell@brew.co.uk'] });
    }
    const nell = (await anna.get('/contacts?search=nell')).json.items[0];
    expect((await anna.delete(`/contacts/${nell.id}`)).json).toEqual({ ok: true });
    expect((await anna.get('/contacts?search=nell')).json.items).toEqual([]);
    const mine = { workspaceId: annaWorkspace, email: 'nell@brew.co.uk' };
    expect(await leads.count({ where: mine })).toBe(0);
    // Gone for good from this workspace, so adding her again works like the first time.
    const again = await anna.post('/contacts/import', { kind: 'email', campaignId: first, lines: ['nell@brew.co.uk'] });
    expect(again.json.added).toBe(1);

    // Once emailed, she stays on record: do not contact is the way to stop her.
    await leads.updateMany({ where: mine, data: { status: 'active', nextStep: 1 } });
    const kept = (await anna.get('/contacts?search=nell')).json.items[0];
    expect((await anna.delete(`/contacts/${kept.id}`)).json.code).toBe('CONTACT_ALREADY_EMAILED');
    expect((await anna.delete('/contacts/nope')).status).toBe(404);
    expect((await ben.delete(`/contacts/${kept.id}`)).status).toBe(404);
  });

  it('downloads the filter as a CSV with the formula guard', async () => {
    await anna.post(`/campaigns/${campaignId}/leads/import`, { csv: 'email,first name\neve@evil.com,=1+1' });
    const reply = await anna.request('GET', '/contacts/export.csv?search=evil');
    expect(reply.status).toBe(200);
    const text = String(reply.json);
    expect(text.split('\r\n')[0]).toContain('Name,Email,Role');
    expect(text).toContain(`'=1+1,eve@evil.com`);
    expect(text).not.toContain('jane@acme.com');
  });

  it('another workspace sees none of it and cannot import into the campaign', async () => {
    expect((await ben.get('/contacts')).json.items).toEqual([]);
    expect((await ben.post('/contacts/import', { kind: 'email', campaignId, lines: ['x@acme.com'] })).status).toBe(404);
  });
});

describe('do not contact', () => {
  let listId: string;

  it('an upload becomes a list of websites, counted, and a check finds the match and its list', async () => {
    const imported = await anna.post('/contacts/import', {
      kind: 'do-not-contact',
      listName: 'Existing customers',
      lines: ['sam@ironworksgym.co.uk', 'https://www.Oldclient.com/about', 'ironworksgym.co.uk', 'nonsense'],
    });
    expect(imported.json).toMatchObject({ added: 2, alreadyThere: 0, skipped: 0, invalid: 1 });
    listId = imported.json.listId;

    const lists = await anna.get('/do-not-contact/lists');
    expect(lists.json.items).toHaveLength(1);
    expect(lists.json.items[0]).toMatchObject({ id: listId, name: 'Existing customers', how: 'Uploaded', entries: 2 });
    expect((await anna.get(`/do-not-contact/lists/${listId}`)).json.entries).toBe(2);
    const entries = await anna.get(`/do-not-contact/lists/${listId}/entries?search=iron`);
    expect(entries.json.items).toEqual([{ id: expect.any(String), value: 'ironworksgym.co.uk', kind: 'site' }]);

    const check = await anna.get('/do-not-contact/check?value=Kemi@IronworksGym.co.uk');
    expect(check.json).toMatchObject({
      value: 'kemi@ironworksgym.co.uk',
      valid: true,
      match: { value: 'ironworksgym.co.uk', kind: 'site', reason: 'manual', list: { id: listId } },
    });
    expect((await anna.get('/do-not-contact/check?value=not a site')).json).toMatchObject({
      valid: false,
      similar: [],
    });
  });

  it('a second upload under the same name adds to the same list', async () => {
    const again = await anna.post('/contacts/import', {
      kind: 'do-not-contact',
      listName: 'existing customers',
      lines: ['new.com'],
    });
    expect(again.json).toMatchObject({ added: 1, listId });
  });

  it('typing one in goes on "Added by hand", is the shared suppression record, and stops a send', async () => {
    const added = await anna.post('/do-not-contact', { values: ['<Blocked@Acme.com>', 'Blocked@acme.com'] });
    expect(added.json).toEqual({ added: 1 });
    const hand = (await anna.get('/do-not-contact/lists')).json.items.find(
      (l: { name: string }) => l.name === 'Added by hand'
    );
    expect(hand).toMatchObject({ how: 'Typed in one at a time', entries: 1 });

    // The sender asks SuppressionsService right before every send (campaign-send.service), and it reads this row.
    const workspaceId = annaWorkspace;
    expect(
      await testDb(api).suppression.findFirst({ where: { workspaceId, value: 'blocked@acme.com' } })
    ).toMatchObject({
      kind: 'email',
      reason: 'manual',
    });
    expect(await api.app.get(SuppressionsService).blocks(workspaceId, 'blocked@acme.com')).toBe(true);
    expect(await api.app.get(SuppressionsService).blocks(workspaceId, 'kemi@ironworksgym.co.uk')).toBe(true);
    const imported = await anna.post('/contacts/import', { kind: 'email', campaignId, lines: ['blocked@acme.com'] });
    expect(imported.json).toMatchObject({ added: 0, skipped: 1 });
  });

  it('blocking a business marks the contact, and the close matches point at the list', async () => {
    await anna.post('/do-not-contact', { values: ['acme.com'], listId });
    const jane = (await anna.get('/contacts?search=jane')).json.items[0];
    expect(jane).toMatchObject({ website: 'acme.com', doNotContact: true });
    const check = await anna.get('/do-not-contact/check?value=acme.co.uk');
    expect(check.json.match).toBeUndefined();
    expect(check.json.similar.map((e: { value: string }) => e.value).sort()).toEqual(['acme.com', 'blocked@acme.com']);
  });

  it('an opt-out is blocked but on no list, and cannot be removed from here', async () => {
    const workspaceId = annaWorkspace;
    const optOut = await testDb(api).suppression.create({
      data: { workspaceId, value: 'left@gone.com', kind: 'email', reason: 'unsubscribe' },
    });
    const check = await anna.get('/do-not-contact/check?value=left@gone.com');
    expect(check.json.match).toMatchObject({ value: 'left@gone.com', reason: 'unsubscribe', list: null });
    expect((await anna.delete(`/do-not-contact/${optOut.id}`)).status).toBe(404);
  });

  it('removes an entry, renames and deletes a list, and the people on it may be emailed again', async () => {
    const entries = (await anna.get(`/do-not-contact/lists/${listId}/entries`)).json.items;
    const acme = entries.find((e: { value: string }) => e.value === 'acme.com');
    expect((await anna.delete(`/do-not-contact/${acme.id}`)).status).toBe(204);
    expect((await anna.get('/contacts?search=jane')).json.items[0].doNotContact).toBe(false);

    expect((await anna.patch(`/do-not-contact/lists/${listId}`, { name: 'Old customers' })).status).toBe(204);
    expect((await anna.get(`/do-not-contact/lists/${listId}`)).json.name).toBe('Old customers');
    expect((await anna.patch(`/do-not-contact/lists/${listId}`, { name: 'acme.com' })).json.code).toBe(
      'VALIDATION_FAILED'
    );

    expect((await anna.delete(`/do-not-contact/lists/${listId}`)).status).toBe(204);
    expect((await anna.get(`/do-not-contact/lists/${listId}`)).status).toBe(404);
    const workspaceId = annaWorkspace;
    expect(await testDb(api).suppression.count({ where: { workspaceId, listId } })).toBe(0);
    expect(await api.app.get(SuppressionsService).blocks(workspaceId, 'kemi@ironworksgym.co.uk')).toBe(false);
  });

  it('another workspace sees 404 for every list and entry, and a member cannot change anything', async () => {
    const mine = (
      await anna.post('/contacts/import', { kind: 'do-not-contact', listName: 'Mine', lines: ['mine.com'] })
    ).json.listId;
    const entry = (await anna.get(`/do-not-contact/lists/${mine}/entries`)).json.items[0];
    expect((await ben.get(`/do-not-contact/lists/${mine}`)).status).toBe(404);
    expect((await ben.get(`/do-not-contact/lists/${mine}/entries`)).status).toBe(404);
    expect((await ben.patch(`/do-not-contact/lists/${mine}`, { name: 'Taken' })).status).toBe(404);
    expect((await ben.delete(`/do-not-contact/lists/${mine}`)).status).toBe(404);
    expect((await ben.delete(`/do-not-contact/${entry.id}`)).status).toBe(404);
    expect((await ben.post('/do-not-contact', { values: ['x.com'], listId: mine })).status).toBe(404);
    expect((await ben.get('/do-not-contact/check?value=mine.com')).json.match).toBeUndefined();

    const cara = await signIn(api, 'cara.contacts@example.com', 'Cara Contacts');
    const me = (await cara.get('/me')).json.user.userId;
    await testDb(api).member.create({ data: { workspaceId: annaWorkspace, userId: me, role: 'member' } });
    const headers = { 'x-workspace-id': annaWorkspace };
    expect((await cara.get('/do-not-contact/lists', headers)).status).toBe(200);
    expect((await cara.post('/do-not-contact', { values: ['x.com'] }, headers)).status).toBe(403);
    expect(
      (await cara.post('/contacts/import', { kind: 'do-not-contact', listName: 'X', lines: ['x.com'] }, headers)).status
    ).toBe(403);
    const someone = (await anna.get('/contacts')).json.items[0];
    expect((await cara.delete(`/contacts/${someone.id}`, headers)).status).toBe(403);
  });
});
