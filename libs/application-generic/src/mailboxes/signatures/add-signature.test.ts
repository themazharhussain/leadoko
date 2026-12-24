import { describe, expect, it } from 'vitest';
import { addSignature, signatureToAdd, textToHtml } from './add-signature.js';

const SIGNATURE = { html: '<p><b>Sophie Turner</b></p>', text: 'Sophie Turner' };

describe('addSignature', () => {
  it('puts the signature under a plain-text email and gives it an HTML part', () => {
    expect(addSignature({ text: 'Hi Ben,\n\nAre we still on for 2 & 3?\n\nThanks\n' }, SIGNATURE)).toEqual({
      text: 'Hi Ben,\n\nAre we still on for 2 & 3?\n\nThanks\n\nSophie Turner',
      html:
        '<p>Hi Ben,</p><p>Are we still on for 2 &amp; 3?</p><p>Thanks</p>' +
        '<div style="margin-top:16px"><p><b>Sophie Turner</b></p></div>',
    });
  });

  it('keeps an HTML body as written and adds nothing for an empty signature', () => {
    expect(addSignature({ text: 'Hi', html: '<p>Hi</p>' }, SIGNATURE).html).toBe(
      '<p>Hi</p><div style="margin-top:16px"><p><b>Sophie Turner</b></p></div>'
    );
    expect(addSignature({ text: 'Hi' }, { html: '', text: '' })).toEqual({ text: 'Hi' });
  });
});

describe('signatureToAdd', () => {
  it('uses the default until one is saved, the saved one after, and none when switched off', () => {
    expect(signatureToAdd({ displayName: 'Sophie Turner' })?.text).toBe('Best regards,\nSophie Turner');
    const saved = { ...SIGNATURE, append: true, source: 'manual' as const };
    expect(signatureToAdd({ signature: saved })).toEqual(SIGNATURE);
    expect(signatureToAdd({ signature: { ...saved, append: false } })).toBeNull();
  });
});

describe('textToHtml', () => {
  it('makes paragraphs at blank lines and breaks inside them', () => {
    expect(textToHtml('One\ntwo\n\nThree')).toBe('<p>One<br>two</p><p>Three</p>');
  });
});
