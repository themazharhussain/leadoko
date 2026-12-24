import { isId, newId } from '@leadoko/dal/ids';
import { describe, expect, it } from 'vitest';
import { outboundKey, parseOutboundKey, sendIdFor } from './outbound-key.js';

describe('outbound key', () => {
  it('round-trips and refuses other keys', () => {
    const key = { campaignId: newId(), leadId: newId(), step: 2 };
    expect(parseOutboundKey(outboundKey(key))).toEqual(key);
    expect(parseOutboundKey('warmup:abc')).toBeNull();
    expect(parseOutboundKey('campaign:x:y:z')).toBeNull();
  });

  it('gives a key the same send id every time, and different keys different ids', () => {
    const [campaignId, leadId] = [newId(), newId()];
    const a = outboundKey({ campaignId, leadId, step: 0 });
    const b = outboundKey({ campaignId, leadId, step: 1 });
    expect(sendIdFor(a)).toBe(sendIdFor(a));
    expect(sendIdFor(a)).not.toBe(sendIdFor(b));
    expect(isId(sendIdFor(a))).toBe(true);
  });
});
