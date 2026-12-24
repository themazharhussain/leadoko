import { describe, expect, it } from 'vitest';
import { healthAdvice, healthChangeWords, healthEventFor, healthKey } from './health-transition.js';

describe('healthEventFor', () => {
  it('is nothing when the standing is the same', () => {
    expect(healthEventFor('watch:normal', { band: 'watch', state: 'normal' })).toBeNull();
  });

  it('names every change by what the customer sees: paused, slowed, or recovered', () => {
    expect(healthEventFor(undefined, { band: 'healthy', state: 'normal' })).toBeNull();
    expect(healthEventFor(undefined, { band: 'watch', state: 'normal' })).toBe('slowed');
    expect(healthEventFor('healthy:normal', { band: 'watch', state: 'normal' })).toBe('slowed');
    expect(healthEventFor('watch:normal', { band: 'throttled', state: 'slow' })).toBe('slowed');
    expect(healthEventFor('throttled:slow', { band: 'quarantined', state: 'paused' })).toBe('paused');
    expect(healthEventFor('healthy:normal', { band: 'healthy', state: 'paused' })).toBe('paused');
    expect(healthEventFor('quarantined:paused', { band: 'throttled', state: 'slow' })).toBe('slowed');
    expect(healthEventFor('throttled:slow', { band: 'healthy', state: 'normal' })).toBe('recovered');
  });

  it('keys a standing by band and state', () => {
    expect(healthKey({ band: 'blocked', state: 'paused' })).toBe('blocked:paused');
  });
});

describe('healthChangeWords', () => {
  it('says what is happening and why, in plain words', () => {
    expect(healthChangeWords({ band: 'throttled', state: 'slow' }, 'spam_landing')).toBe(
      'Warm-up for this inbox is now slowed to half volume, with longer gaps between emails because too much of its warm-up mail is landing in spam.'
    );
    expect(healthChangeWords({ band: 'healthy', state: 'paused' }, 'dns_broken')).toMatch(
      /^Warm-up for this inbox is now paused because/
    );
    expect(healthChangeWords({ band: 'healthy', state: 'normal' })).toBe(
      'Warm-up for this inbox is now running normally.'
    );
  });
});

describe('healthAdvice', () => {
  it("gives the reason's advice, and sends the owner to check blocklists by hand when bounces named reputation", () => {
    expect(healthAdvice('dns_broken')).toMatch(/^Fix the records on the Domains page/);
    expect(healthAdvice('spam_landing')).toBeUndefined();
    const both = healthAdvice('bounces_high', true);
    expect(both).toMatch(/^Check the addresses this inbox has been sending to\./);
    expect(both).toMatch(/mxtoolbox\.com.+spamhaus\.org/);
    expect(healthAdvice('spam_landing', true)).toMatch(/^Some of its recent bounces/);
    expect(healthAdvice(undefined, false)).toBeUndefined();
  });
});
