import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DELEGATION_SCOPES, delegatedClient, googleTokenReason } from './google-workspace.js';

function keyFile(contents: Record<string, unknown>): string {
  const path = join(mkdtempSync(join(tmpdir(), 'google-key-')), 'key.json');
  writeFileSync(path, JSON.stringify(contents));
  return path;
}

describe('delegatedClient', () => {
  it('signs as the service account in the key file, acting as the person, with all three scopes', () => {
    const path = keyFile({
      type: 'service_account',
      client_email: 'mailboxes@example.iam.gserviceaccount.com',
      private_key: 'k',
    });
    const client = delegatedClient(path, 'sam@example.com');
    expect(client.email).toBe('mailboxes@example.iam.gserviceaccount.com');
    expect(client.key).toBe('k');
    expect(client.subject).toBe('sam@example.com');
    expect(client.scopes).toEqual(DELEGATION_SCOPES);
  });

  it('refuses a key file without the service account email or key', () => {
    expect(() => delegatedClient(keyFile({ client_id: '123' }), 'sam@example.com')).toThrow(
      /not a service account key/
    );
  });
});

describe('googleTokenReason', () => {
  it("keeps Google's own error and description", () => {
    const refused = { response: { data: { error: 'invalid_grant', error_description: 'Invalid issuer: null' } } };
    expect(googleTokenReason(refused)).toBe('invalid_grant: Invalid issuer: null');
    expect(googleTokenReason({ response: { data: { error: 'unauthorized_client' } } })).toBe('unauthorized_client');
    expect(googleTokenReason(new Error('socket hang up'))).toBe('socket hang up');
  });
});
