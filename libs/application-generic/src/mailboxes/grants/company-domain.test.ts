import { describe, expect, it } from 'vitest';
import { companyDomain } from './grants.service.js';

describe('companyDomain', () => {
  it('takes the domain from an address, a website or a typed domain', () => {
    for (const typed of [
      'acme.com',
      ' Acme.COM ',
      'sam@acme.com',
      'Sam.Jones@Acme.com',
      'www.acme.com',
      'https://www.acme.com/about',
    ]) {
      expect([typed, companyDomain(typed)]).toEqual([typed, 'acme.com']);
    }
  });
});
