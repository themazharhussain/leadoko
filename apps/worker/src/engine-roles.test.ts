import { describe, expect, it } from 'vitest';
import { parseEngineRoles } from './engine-roles.js';

describe('parseEngineRoles', () => {
  it('accepts the known roles', () => {
    expect(parseEngineRoles(['scheduler', 'sender', 'worker'])).toEqual(new Set(['scheduler', 'sender', 'worker']));
  });

  it('refuses a typo instead of running nothing', () => {
    expect(() => parseEngineRoles(['scheduler', 'sendr'])).toThrow('Unknown engine role "sendr"');
  });

  it('refuses an empty list', () => {
    expect(() => parseEngineRoles([])).toThrow('empty');
  });
});
