import { describe, expect, it } from 'vitest';
import { hasProofRecord, proofRecordName, proofRecordValue } from './domains/domain-proof.js';
import { parseImportCsv } from './imports/import-parse.js';
import { detectProvider, receivingHost } from './provider-detect.js';

describe('detectProvider', () => {
  const mx = (hosts: string[]) => async () => hosts.map((exchange) => ({ exchange }));

  it('knows the consumer domains without asking DNS', async () => {
    const unused = async () => {
      throw new Error('should not look up');
    };
    expect(await detectProvider('anna@gmail.com', unused)).toBe('google');
    expect(await detectProvider('anna@hotmail.co.uk', unused)).toBe('microsoft');
  });

  it('reads a business domain from its mail servers', async () => {
    expect(await detectProvider('anna@acme.com', mx(['aspmx.l.google.com']))).toBe('google');
    expect(await detectProvider('anna@acme.com', mx(['acme-com.mail.protection.outlook.com']))).toBe('microsoft');
    expect(await detectProvider('anna@acme.com', mx(['mx.zoho.eu']))).toBe('other');
  });

  it('calls a domain with no mail servers unsupported, not an error', async () => {
    const failing = async () => {
      throw new Error('ENOTFOUND');
    };
    expect(await detectProvider('anna@nowhere.example', failing)).toBe('other');
  });
});

describe('receivingHost', () => {
  const mx = (hosts: string[]) => async () => hosts.map((exchange) => ({ exchange }));

  it('finds Google behind a Microsoft account named after a Google Workspace address', async () => {
    expect(await receivingHost('user@example.com', mx(['smtp.google.com']))).toBe('google');
  });

  it('says who receives a business domain and a consumer one', async () => {
    expect(await receivingHost('anna@acme.com', mx(['acme-com.mail.protection.outlook.com']))).toBe('microsoft');
    expect(await receivingHost('anna@acme.com', mx(['mx.zoho.eu']))).toBe('other');
    expect(await receivingHost('anna@outlook.com', mx([]))).toBe('microsoft');
  });

  it('gives no answer when DNS gives none, so a hiccup never blocks a connect', async () => {
    const failing = async () => {
      throw new Error('ETIMEOUT');
    };
    expect(await receivingHost('anna@acme.com', failing)).toBeNull();
    expect(await receivingHost('anna@acme.com', mx([]))).toBeNull();
  });
});

describe('domain proof', () => {
  const secret = 'x'.repeat(32);

  it('gives each workspace its own code for the same domain', () => {
    const a = proofRecordValue(secret, 'workspace-a', 'google', 'acme.com');
    const b = proofRecordValue(secret, 'workspace-b', 'google', 'acme.com');

    expect(a).toMatch(/^leadoko-verify=[\w-]{32}$/);
    expect(a).not.toBe(b);
    expect(proofRecordName('Acme.com')).toBe('_leadoko.acme.com');
  });

  it('accepts the record only when the value matches, including when DNS splits it', async () => {
    const value = proofRecordValue(secret, 'workspace-a', 'google', 'acme.com');
    const split = [[value.slice(0, 10), value.slice(10)]];

    expect(await hasProofRecord('acme.com', value, async () => split)).toBe(true);
    expect(await hasProofRecord('acme.com', value, async () => [['leadoko-verify=other']])).toBe(false);
    expect(
      await hasProofRecord('acme.com', value, async () => {
        throw new Error('ENODATA');
      })
    ).toBe(false);
  });
});

describe('parseImportCsv', () => {
  it('reads the columns by their names, in any order', () => {
    const { rows, problems } = parseImportCsv('Name,Password,Email\nAnna,abcd efgh ijkl mnop,Anna@acme.com');

    expect(problems).toEqual([]);
    expect(rows).toEqual([
      {
        line: 2,
        address: 'anna@acme.com',
        password: 'abcd efgh ijkl mnop',
        displayName: 'Anna',
        signature: undefined,
        server: undefined,
      },
    ]);
  });

  it('gives every row it cannot import a plain reason, and imports the rest', () => {
    const csv = [
      'email,password,imap_host,smtp_host,imap_port',
      'anna@acme.com,secret,,,',
      'not an address,secret,,,',
      'ANNA@acme.com,again,,,',
      'ben@acme.com,,,,',
      'cara@acme.com,secret,imap.acme.com,,',
      'dan@acme.com,secret,imap.acme.com,smtp.acme.com,nine',
    ].join('\n');
    const { rows, problems } = parseImportCsv(csv);

    expect(rows.map((row) => row.address)).toEqual(['anna@acme.com']);
    expect(problems.map(({ line, reason }) => [line, reason])).toEqual([
      [3, 'This is not an email address.'],
      [4, 'This address is in the file twice; only the first is imported.'],
      [5, 'There is no password.'],
      [6, 'Give both imap_host and smtp_host, or leave both empty.'],
      [7, 'A port must be a number, such as 993 or 465.'],
    ]);
  });

  it('keeps passwords that contain commas or quotes when the cell is quoted', () => {
    const { rows } = parseImportCsv('email,password,name\nben@acme.com,"pa,ss ""x""",Ben');

    expect(rows[0]).toMatchObject({ password: 'pa,ss "x"', displayName: 'Ben' });
  });

  it('reads server columns for providers we do not recognise, with the usual ports by default', () => {
    const csv = 'email,password,imap_host,smtp_host,smtp_port\nanna@acme.com,secret,imap.acme.com,smtp.acme.com,587';

    expect(parseImportCsv(csv).rows[0]?.server).toEqual({
      imapHost: 'imap.acme.com',
      imapPort: 993,
      smtpHost: 'smtp.acme.com',
      smtpPort: 587,
    });
  });

  it('reads a signature column, with \\n as a new line', () => {
    const csv =
      'email,password,name,signature\n' +
      'anna@acme.com,secret,Anna Smith,"Anna Smith\\nOffice Manager, Acme"\n' +
      'ben@acme.com,secret,Ben,';

    const [anna, ben] = parseImportCsv(csv).rows;
    expect(anna?.signature).toBe('Anna Smith\nOffice Manager, Acme');
    expect(ben?.signature).toBeUndefined();
  });

  it('refuses a file without email and password columns, with no rows, or over 500 rows', () => {
    expect(() => parseImportCsv('anna@acme.com,secret')).toThrow('first row must name the columns');
    expect(() => parseImportCsv('email,password\n')).toThrow('no inboxes');
    const many = ['email,password', ...Array.from({ length: 501 }, (_, i) => `user${i}@acme.com,secret`)].join('\n');
    expect(() => parseImportCsv(many)).toThrow('up to 500');
  });
});
