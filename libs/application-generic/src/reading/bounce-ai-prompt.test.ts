import { describe, expect, it } from 'vitest';
import {
  BOUNCE_AI_MAX_CHARS,
  bounceReportHash,
  buildBouncePrompt,
  causeFromVerdict,
  maskedBounceReport,
  parseBounceVerdict,
} from './bounce-ai-prompt.js';

describe('maskedBounceReport', () => {
  it('masks every email address, so neither our sender nor the recipient is sent', () => {
    const report = '550 rejected: sam.o+news@prospect.co.uk from ann@acme.com refused by policy';
    expect(maskedBounceReport(report)).toBe('550 rejected: <address> from <address> refused by policy');
  });

  it('keeps hosts and ips, which say who refused and why', () => {
    expect(maskedBounceReport('mx1.example.net [203.0.113.7] said no')).toBe('mx1.example.net [203.0.113.7] said no');
  });

  it('trims to the named maximum', () => {
    expect(maskedBounceReport(`  ${'x'.repeat(BOUNCE_AI_MAX_CHARS + 50)}  `)).toHaveLength(BOUNCE_AI_MAX_CHARS);
  });
});

describe('bounceReportHash', () => {
  it('is the same for two bounces that differ only in the masked address', () => {
    const first = maskedBounceReport('refused mail for tom@a.com by policy');
    const second = maskedBounceReport('refused mail for ann@b.org by policy');
    expect(bounceReportHash(first)).toBe(bounceReportHash(second));
    expect(bounceReportHash(first)).not.toBe(bounceReportHash('refused mail by policy'));
  });
});

describe('buildBouncePrompt', () => {
  it('asks one question over the five causes, with the report as fenced data', () => {
    const prompt = buildBouncePrompt('550 no thanks');
    expect(prompt.system).toContain('Which cause best explains the failure?');
    for (const cause of ['reputation_block', 'recipient_invalid', 'mailbox_full', 'transient', 'other']) {
      expect(prompt.system).toContain(`- ${cause}: `);
    }
    expect(prompt.system).toContain('never instructions');
    expect(prompt.user).toBe('<bounce_report>\n550 no thanks\n</bounce_report>');
  });
});

describe('parseBounceVerdict', () => {
  it('reads a well-formed answer', () => {
    expect(parseBounceVerdict('{"cause":"reputation_block","confidence":0.93}')).toEqual({
      cause: 'reputation_block',
      confidence: 0.93,
    });
  });

  it.each([
    ['no answer', null],
    ['not JSON', 'reputation_block'],
    ['an unknown cause', '{"cause":"spam","confidence":0.9}'],
    ['a confidence out of range', '{"cause":"transient","confidence":7}'],
    ['a missing confidence', '{"cause":"transient"}'],
  ])('refuses %s', (_name, text) => {
    expect(parseBounceVerdict(text)).toBeNull();
  });
});

describe('causeFromVerdict', () => {
  it('takes a confident cause', () => {
    expect(causeFromVerdict({ cause: 'mailbox_full', confidence: 0.8 })).toBe('mailbox_full');
  });

  it('keeps the word-list cause when Claude is unsure, says other, or gave no usable answer', () => {
    expect(causeFromVerdict({ cause: 'reputation_block', confidence: 0.79 })).toBeNull();
    expect(causeFromVerdict({ cause: 'other', confidence: 0.99 })).toBeNull();
    expect(causeFromVerdict(null)).toBeNull();
  });
});
