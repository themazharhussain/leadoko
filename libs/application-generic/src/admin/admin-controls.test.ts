import { describe, expect, it } from 'vitest';
import { isControlKey, listControls } from './admin-controls.js';

const config = {
  SENDING_DISABLED: true,
  PAID_CALLS_DISABLED: false,
  HUNTER_CREDITS_DISABLED: false,
  WARMUP_LIBRARY_TOP_UP: false,
};

describe('listControls', () => {
  it('reads each switch from the settings the engine booted with', () => {
    const controls = listControls(config);
    expect(controls.map((control) => [control.key, control.on])).toEqual(
      Object.entries(config).map(([key, on]) => [key, on])
    );
    for (const control of controls) expect(control.title.length).toBeGreaterThan(0);
  });

  it('knows which keys are switches', () => {
    expect(isControlKey('SENDING_DISABLED')).toBe(true);
    expect(isControlKey('DATABASE_URL')).toBe(false);
  });
});
