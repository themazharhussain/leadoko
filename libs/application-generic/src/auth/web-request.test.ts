import type { FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { sendWebResponse, toWebRequest, trustedHeaders } from './web-request.js';

const fastifyRequest = (overrides: Partial<FastifyRequest>) =>
  ({ method: 'GET', url: '/api/v1/auth/get-session', headers: {}, ...overrides }) as FastifyRequest;

describe('toWebRequest', () => {
  it('keeps the path, query, method and cookies', async () => {
    const request = toWebRequest(
      fastifyRequest({
        url: '/api/v1/auth/magic-link/verify?token=abc',
        headers: { cookie: 'a=1', origin: 'http://x' },
      }),
      'http://localhost:3003'
    );

    expect(request.url).toBe('http://localhost:3003/api/v1/auth/magic-link/verify?token=abc');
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
      'http://localhost:3003'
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

describe('trustedHeaders', () => {
  it('replaces every client-written address header with the address our proxy saw', () => {
    const headers = trustedHeaders(
      fastifyRequest({
        ip: '203.0.113.9',
        headers: {
          'x-forwarded-for': '1.2.3.4, 203.0.113.9',
          'x-real-ip': '1.2.3.4',
          'cf-connecting-ip': '5.6.7.8',
          forwarded: 'for=9.9.9.9',
          cookie: 'a=1',
        },
      })
    );

    expect(headers.get('x-forwarded-for')).toBe('203.0.113.9');
    expect(headers.get('x-real-ip')).toBeNull();
    expect(headers.get('cf-connecting-ip')).toBeNull();
    expect(headers.get('forwarded')).toBeNull();
    expect(headers.get('cookie')).toBe('a=1');
  });
});
