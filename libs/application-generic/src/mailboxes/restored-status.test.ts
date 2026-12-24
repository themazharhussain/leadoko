import { describe, expect, it } from 'vitest';
import { restoredStatus } from './restored-status.js';

describe('restoredStatus', () => {
  it('puts a recovered seed straight back to ready', () => {
    expect(restoredStatus('seed')).toBe('ready');
  });

  it('puts a recovered client inbox on connected, for warm-up to move on', () => {
    expect(restoredStatus('client')).toBe('connected');
  });
});
