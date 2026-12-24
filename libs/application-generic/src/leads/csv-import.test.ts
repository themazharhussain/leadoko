import { describe, expect, it } from 'vitest';
import { CSV_MAX_ROWS, cleanDomain, cleanEmail, isPlaceholderDomain, parseCsv, parseLeadsCsv } from './csv-import.js';

describe('parseCsv', () => {
  it('reads quoted cells with commas, newlines and doubled quotes, and both line endings', () => {
    const rows = parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\nlast,');
    expect(rows).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nthere'],
      ['last', ''],
    ]);
  });
});

describe('parseLeadsCsv', () => {
  it('maps common header names, lowercases addresses and takes the domain from the website or the address', () => {
    const csv = [
      '﻿First Name,Surname,Job Title,Company,Website,E-mail',
      'Jane,Cooper,Head of Ops,Acme Ltd,https://www.Acme.com/about,Jane.Cooper@ACME.com',
      'Sam,,,,,sam@samsbakery.org',
      '',
    ].join('\n');
    expect(parseLeadsCsv(csv)).toEqual({
      leads: [
        {
          email: 'jane.cooper@acme.com',
          firstName: 'Jane',
          lastName: 'Cooper',
          title: 'Head of Ops',
          companyName: 'Acme Ltd',
          companyDomain: 'acme.com',
        },
        {
          email: 'sam@samsbakery.org',
          firstName: 'Sam',
          lastName: undefined,
          title: undefined,
          companyName: undefined,
          companyDomain: 'samsbakery.org',
        },
      ],
      invalid: 0,
    });
  });

  it('counts rows without a usable address, and everything without an email column', () => {
    expect(parseLeadsCsv('email,name\nnot-an-email,Bob\n,Ann\nok@acme.com,Cy').invalid).toBe(2);
    expect(parseLeadsCsv('name,company\nBob,Acme')).toEqual({ leads: [], invalid: 1 });
  });

  it('drops names that carry links or markup rather than refusing the row', () => {
    const [lead] = parseLeadsCsv('email,first\nbob@acme.com,"<b>Bob</b> see www.evil.com"').leads;
    expect(lead?.firstName).toBeUndefined();
    expect(lead?.email).toBe('bob@acme.com');
  });

  it('stops at the row cap and counts the rest', () => {
    const rows = Array.from({ length: CSV_MAX_ROWS + 3 }, (_, i) => `p${i}@acme.com`);
    const parsed = parseLeadsCsv(`email\n${rows.join('\n')}`);
    expect(parsed.leads).toHaveLength(CSV_MAX_ROWS);
    expect(parsed.invalid).toBe(3);
  });
});

describe('cleanDomain and cleanEmail', () => {
  it('normalises domains and refuses anything that is not one', () => {
    expect(cleanDomain('HTTP://WWW.Acme.co.uk/path?x=1')).toBe('acme.co.uk');
    expect(cleanDomain('acme.com.')).toBe('acme.com');
    expect(cleanDomain('not a domain')).toBeNull();
    expect(cleanDomain('localhost')).toBeNull();
  });

  it('leaves out sample and template addresses, never a real domain that only looks similar', () => {
    const parsed = parseLeadsCsv(
      'email\nanna@yourcompany.com\nben@your-domain.co.uk\njo@example.com\nkay@shop.test\nreal@examples.co.uk'
    );
    expect(parsed.leads.map((lead) => lead.email)).toEqual(['real@examples.co.uk']);
    expect(parsed.invalid).toBe(4);
    expect(isPlaceholderDomain('company.co.uk')).toBe(false);
  });

  it('accepts a plain address, with or without angle brackets', () => {
    expect(cleanEmail('<Jane@Acme.com>')).toBe('jane@acme.com');
    expect(cleanEmail('jane at acme')).toBeNull();
  });
});
