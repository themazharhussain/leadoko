import type { AppConfig } from '../config/config.js';

// The dev test-send tool may only ever email our own test inboxes, and never from production (CLAUDE.md, Do not).

/** Null when a test send is allowed; otherwise the reason it is refused. */
export function testSendRefusal(config: Pick<AppConfig, 'APP_ENV' | 'TEST_RECIPIENTS'>, to: string): string | null {
  if (config.APP_ENV !== 'local' && config.APP_ENV !== 'dev') return 'test sends run only when APP_ENV is local or dev';
  const allowed = new Set(config.TEST_RECIPIENTS.map((address) => address.toLowerCase()));
  if (!allowed.has(to.trim().toLowerCase())) return `${to} is not in TEST_RECIPIENTS`;
  return null;
}
