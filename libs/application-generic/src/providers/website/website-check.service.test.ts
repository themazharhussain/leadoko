import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Db } from '@leadoko/dal/db';
import { describe, expect, it } from 'vitest';
import {
  type PinConnection,
  pinConnection,
  pinnedLookup,
  type ResolveHost,
  WebsiteCheckService,
} from './website-check.service.js';

const db = { company: { findUnique: async () => null, updateMany: async () => ({ count: 0 }) } } as unknown as Db;

function serviceWith(resolve: ResolveHost, pin: PinConnection, fetch: typeof globalThis.fetch) {
  return new WebsiteCheckService(db, fetch, resolve, pin);
}

describe('WebsiteCheckService connection', () => {
  it('connects to the address that passed the check, even when the name later answers with another', async () => {
    const answers = [[{ address: '93.184.216.34' }], [{ address: '10.0.0.5' }]];
    const pinned: string[] = [];
    const pin: PinConnection = (address) => {
      pinned.push(address);
      return { dispatcher: { address }, close: async () => undefined };
    };
    const seen: unknown[] = [];
    const fetch = (async (_url: string, init: { dispatcher?: unknown }) => {
      seen.push(init.dispatcher);
      return new Response('<title>Hello</title>', { status: 200 });
    }) as unknown as typeof globalThis.fetch;

    const service = serviceWith(async () => answers.shift() ?? [], pin, fetch);
    const result = await service.check('example.com');

    expect(result.state).toBe('live');
    expect(pinned).toEqual(['93.184.216.34']);
    expect(seen).toEqual([{ address: '93.184.216.34' }]);
  });

  it('refuses a name when any of its addresses is private, and never connects', async () => {
    let connected = false;
    const pin: PinConnection = (address) => {
      connected = true;
      return { dispatcher: { address }, close: async () => undefined };
    };
    const fetch = (async () => new Response('')) as unknown as typeof globalThis.fetch;
    const service = serviceWith(async () => [{ address: '93.184.216.34' }, { address: '169.254.169.254' }], pin, fetch);

    expect((await service.check('example.com')).state).toBe('dead');

    expect(connected).toBe(false);
  });
});

describe('pinnedLookup', () => {
  it('answers every name with the checked address, in both shapes Node asks for', () => {
    const lookup = pinnedLookup('93.184.216.34');
    let single: unknown;
    let all: unknown;
    lookup('whatever.test', { family: 0 }, (_error, address, family) => {
      single = [address, family];
    });
    lookup('whatever.test', { all: true }, (_error, addresses) => {
      all = addresses;
    });

    expect(single).toEqual(['93.184.216.34', 4]);
    expect(all).toEqual([{ address: '93.184.216.34', family: 4 }]);
  });
});

describe('pinConnection', () => {
  it('reaches the pinned address whatever the URL names', async () => {
    const server = createServer((request, reply) => reply.end(`host=${request.headers.host}`));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    const connection = pinConnection('127.0.0.1');
    try {
      const response = await fetch(`http://rebind.invalid:${port}/`, {
        dispatcher: connection.dispatcher,
      } as RequestInit);
      expect(await response.text()).toBe(`host=rebind.invalid:${port}`);
    } finally {
      await connection.close();
      server.close();
    }
  });
});
