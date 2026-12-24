import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHealthServer } from './health-server.js';

let base: string;
let close: () => void;

beforeAll(async () => {
  // Port 0 lets the system pick a free port, so the test never clashes with a running engine.
  const server = await startHealthServer(0);
  const { address, port } = server.address() as AddressInfo;
  base = `http://${address}:${port}`;
  close = () => server.close();
});

afterAll(() => close());

describe('engine health check', () => {
  it('answers GET /health with ok, on this machine only', async () => {
    const response = await fetch(`${base}/health`);

    expect(base).toMatch(/^http:\/\/127\.0\.0\.1:/);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers anything else with 404', async () => {
    expect((await fetch(`${base}/`)).status).toBe(404);
    expect((await fetch(`${base}/health`, { method: 'POST' })).status).toBe(404);
  });
});
