import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Client, signIn } from './client.js';
import { startTestApi, type TestApi } from './test-api.js';

// docs/contacts.md, Saved emails: the template routes and the link from a campaign, against the test database.

let api: TestApi;
let anna: Client;
let ben: Client;

beforeAll(async () => {
  api = await startTestApi();
  anna = await signIn(api, 'anna.templates@example.com', 'Anna Templates');
  ben = await signIn(api, 'ben.templates@example.com', 'Ben Templates');
});

afterAll(async () => {
  await api?.app.close();
});

const reminder = { waitDays: 3, versions: [{ subject: '', body: 'Just floating this back up, {{firstName}}.' }] };

describe('templates', () => {
  it('starts empty, creates one with a blank first email, lists, reads and renames it', async () => {
    expect((await anna.get('/templates')).json).toEqual({ items: [], nextCursor: null });

    const created = await anna.post('/templates', { name: 'Sponsorship intro' });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ name: 'Sponsorship intro', usedBy: [] });
    expect(created.json.emails).toEqual([
      { id: expect.any(String), waitDays: 0, versions: [{ subject: '', body: '', sent: 0, opened: 0, replied: 0 }] },
    ]);
    const id = created.json.id;

    expect((await anna.get('/templates?search=sponsor')).json.items.map((t: { id: string }) => t.id)).toEqual([id]);
    expect((await anna.patch(`/templates/${id}`, { name: 'Sponsorship, v2' })).status).toBe(204);
    expect((await anna.get(`/templates/${id}`)).json.name).toBe('Sponsorship, v2');
    expect((await anna.post('/templates', { name: 'acme.com' })).json.code).toBe('VALIDATION_FAILED');
  });

  it('saves an email with its versions, adds a reminder under a new id, and refuses a bad tag', async () => {
    const template = (await anna.post('/templates', { name: 'Follow-ups' })).json;
    const first = template.emails[0].id;
    const versions = [
      { subject: 'Quick one, {{firstName}}', body: 'Hi {{firstName}}, worth a chat?' },
      { subject: 'An idea for {{company}}', body: 'Hi {{firstName}}, short one.' },
    ];
    expect((await anna.put(`/templates/${template.id}/emails/${first}`, { waitDays: 0, versions })).status).toBe(204);
    expect((await anna.put(`/templates/${template.id}/emails/reminder-1`, reminder)).status).toBe(204);

    const saved = (await anna.get(`/templates/${template.id}`)).json;
    expect(saved.emails.map((e: { id: string }) => e.id)).toEqual([first, 'reminder-1']);
    expect(saved.emails[0].versions.map((v: { subject: string }) => v.subject)).toEqual(versions.map((v) => v.subject));

    const badTag = await anna.put(`/templates/${template.id}/emails/${first}`, {
      waitDays: 0,
      versions: [{ subject: 'Hi {{frstName}}', body: 'x' }],
    });
    expect(badTag.json.code).toBe('VALIDATION_FAILED');
    expect((await anna.put(`/templates/${template.id}/emails/bad id!`, reminder)).status).toBe(404);
  });

  it('removes a reminder but never the first email', async () => {
    const template = (await anna.post('/templates', { name: 'Trim me' })).json;
    await anna.put(`/templates/${template.id}/emails/reminder-1`, reminder);
    expect((await anna.delete(`/templates/${template.id}/emails/reminder-1`)).status).toBe(204);
    expect((await anna.delete(`/templates/${template.id}/emails/reminder-1`)).status).toBe(404);
    const first = template.emails[0].id;
    expect((await anna.delete(`/templates/${template.id}/emails/${first}`)).json.code).toBe('VALIDATION_FAILED');
  });

  it('a campaign built from a saved email shows under "used by"; one from another workspace is 404', async () => {
    const template = (await anna.post('/templates', { name: 'Used' })).json;
    const steps = [{ subject: 'Quick one', body: 'Hi there', offsetDays: 0 }];
    const campaign = await anna.post('/campaigns', { name: 'Gyms', steps, templateId: template.id });
    expect(campaign.json.templateId).toBe(template.id);
    expect((await anna.get(`/templates/${template.id}`)).json.usedBy).toEqual([{ id: campaign.json.id, name: 'Gyms' }]);

    expect((await anna.patch(`/campaigns/${campaign.json.id}`, { templateId: null })).json.templateId).toBeUndefined();
    expect((await anna.get(`/templates/${template.id}`)).json.usedBy).toEqual([]);
    expect((await ben.post('/campaigns', { name: 'Theirs', steps, templateId: template.id })).status).toBe(404);
  });

  it('another workspace sees 404 on every route', async () => {
    const id = (await anna.post('/templates', { name: 'Private' })).json.id;
    expect((await ben.get('/templates')).json.items).toEqual([]);
    expect((await ben.get(`/templates/${id}`)).status).toBe(404);
    expect((await ben.patch(`/templates/${id}`, { name: 'Mine' })).status).toBe(404);
    expect((await ben.put(`/templates/${id}/emails/reminder-1`, reminder)).status).toBe(404);
    expect((await ben.delete(`/templates/${id}/emails/reminder-1`)).status).toBe(404);
  });
});
