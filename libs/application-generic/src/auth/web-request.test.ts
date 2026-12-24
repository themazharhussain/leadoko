import type { FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { sendWebResponse, toWebRequest } from './web-request.js';

const fastifyRequest = (overrides: Partial<FastifyRequest>) =>
  ({ method: 'GET', url: '/api/v1/auth/get-session', headers: {}, ...overrides }) as FastifyRequest;

describe('toWebRequest', () => {
  it('keeps the path, query, method and cookies', async () => {
    const request = toWebRequest(
      fastifyRequest({
        url: '/api/v1/auth/magic-link/verify?token=abc',
        headers: { cookie: 'a=1', origin: 'http://x' },
      }),
      'http://localhost:3001'
    );

    expect(request.url).toBe('http://localhost:3001/api/v1/auth/magic-link/verify?token=abc');
    expect(request.headers.get('cookie')).toBe('a=1');
    expect(request.headers.get('origin')).toBe('http://x');
    expect(request.body).toBeNull();
  });

  it('rebuilds a JSON body and drops the old length', async () => {
    const request = toWebRequest(
      fastifyRequest({
        method: 'POST',
        url: '/api/v1/auth/sign-in/magic-link',
        headers: { 'content-type': 'application/json', 'content-length': '999' },
        body: { email: 'anna@acme.com' },
      }),
      'http://localhost:3001'
    );

    expect(request.headers.get('content-length')).toBeNull();
    expect(await request.json()).toEqual({ email: 'anna@acme.com' });
  });
});

describe('sendWebResponse', () => {
  it('sends each cookie as its own header', async () => {
    const sent: { status?: number; headers: Record<string, unknown>; body?: unknown } = { headers: {} };
    const reply = {
      status(code: number) {
        sent.status = code;
        return this;
      },
      header(name: string, value: unknown) {
        sent.headers[name] = value;
        return this;
      },
      async send(body: unknown) {
        sent.body = body;
      },
    } as unknown as FastifyReply;

    const headers = new Headers({ location: '/campaigns' });
    headers.append('set-cookie', 'leadoko.session_token=a; HttpOnly');
    headers.append('set-cookie', 'leadoko.session_data=b; HttpOnly');
    await sendWebResponse(new Response(null, { status: 302, headers }), reply);

    expect(sent.status).toBe(302);
    expect(sent.headers.location).toBe('/campaigns');
    expect(sent.headers['set-cookie']).toEqual([
      'leadoko.session_token=a; HttpOnly',
      'leadoko.session_data=b; HttpOnly',
    ]);
  });
});
