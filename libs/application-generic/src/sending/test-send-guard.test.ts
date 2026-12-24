import { describe, expect, it } from 'vitest';
import { testSendRefusal } from './test-send-guard.js';

describe('testSendRefusal', () => {
  const recipients = ['seed.one@example.com', 'Seed.Two@example.com'];

  it('allows a listed test inbox on local and dev', () => {
    expect(testSendRefusal({ APP_ENV: 'local', TEST_RECIPIENTS: recipients }, 'SEED.ONE@example.com')).toBeNull();
    expect(testSendRefusal({ APP_ENV: 'dev', TEST_RECIPIENTS: recipients }, 'seed.two@example.com')).toBeNull();
  });

  it('refuses production even for a listed inbox', () => {
    expect(testSendRefusal({ APP_ENV: 'production', TEST_RECIPIENTS: recipients }, 'seed.one@example.com')).toMatch(
      /local or dev/
    );
  });

  it('refuses anyone not listed, and everyone when the list is empty', () => {
    expect(testSendRefusal({ APP_ENV: 'local', TEST_RECIPIENTS: recipients }, 'prospect@acme.com')).toMatch(/not in/);
    expect(testSendRefusal({ APP_ENV: 'local', TEST_RECIPIENTS: [] }, 'seed.one@example.com')).toMatch(/not in/);
  });
});
