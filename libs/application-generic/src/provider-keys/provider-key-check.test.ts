import { describe, expect, it } from 'vitest';
import { json, scriptedFetch } from '../providers/test-fakes.js';
import { ProviderKeyCheck } from './provider-key-check.js';

function checker(replies: (Response | Error)[]) {
  const { fetch, requests } = scriptedFetch(replies);
  return { check: new ProviderKeyCheck(fetch), requests };
}

describe('ProviderKeyCheck', () => {
  it('accepts a key the provider answers 200 to, sending it in a header for Hunter and Anthropic', async () => {
    const hunter = checker([json({ data: {} })]);
    await expect(hunter.check.verify('hunter', 'hunter-key-0123456789')).resolves.toBeUndefined();
    expect(hunter.requests[0]?.url).toBe('https://api.hunter.io/v2/account');
    expect(hunter.requests[0]?.init.headers).toMatchObject({ 'x-api-key': 'hunter-key-0123456789' });

    const anthropic = checker([json({ data: [] })]);
    await anthropic.check.verify('anthropic', 'sk-ant-key-0123456789');
    expect(anthropic.requests[0]?.url).toContain('https://api.anthropic.com/v1/models');
    expect(anthropic.requests[0]?.init.headers).toMatchObject({ 'x-api-key': 'sk-ant-key-0123456789' });

    const verifier = checker([json({ credits: 100, error: '' })]);
    await verifier.check.verify('millionverifier', 'mv-key-0123456789');
    expect(verifier.requests[0]?.url).toContain('https://api.millionverifier.com/api/v3/credits');
  });

  it('turns a refused key into PROVIDER_KEY_INVALID without the provider words', async () => {
    for (const provider of ['hunter', 'anthropic'] as const) {
      const { check } = checker([json({ error: { message: 'invalid x-api-key sk-secret-words' } }, 401)]);
      const failure = await check.verify(provider, 'key-0123456789012345').catch((error: unknown) => error);
      expect(failure).toMatchObject({ code: 'PROVIDER_KEY_INVALID' });
      expect(String((failure as Error).message)).not.toContain('sk-secret-words');
    }
    const verifier = checker([json({ credits: null, error: 'apikey_invalid' })]);
    await expect(verifier.check.verify('millionverifier', 'mv-key-0123456789')).rejects.toMatchObject({
      code: 'PROVIDER_KEY_INVALID',
    });
  });

  it('says the check could not be made when the provider is down or unreachable', async () => {
    const down = checker([json({}, 503)]);
    await expect(down.check.verify('hunter', 'hunter-key-0123456789')).rejects.toMatchObject({
      code: 'PROVIDER_KEY_CHECK_UNAVAILABLE',
    });
    const unreachable = checker([new Error('ECONNRESET')]);
    await expect(unreachable.check.verify('anthropic', 'sk-ant-key-0123456789')).rejects.toMatchObject({
      code: 'PROVIDER_KEY_CHECK_UNAVAILABLE',
    });
  });
});
