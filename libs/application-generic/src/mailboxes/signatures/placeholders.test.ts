import { describe, expect, it } from 'vitest';
import { fillSignature, senderFields, unknownPlaceholders } from './placeholders.js';

const TEMPLATE = '<p>{{sender.fullName}}</p><p>{{ sender.firstName }} / {{sender.lastName}}</p><p>{{sender.email}}</p>';

describe('fillSignature', () => {
  it('fills each mailbox its own name and address', () => {
    expect(fillSignature(TEMPLATE, { name: 'Sophie Anne Turner', address: 'sophie@hf.co.uk' }, { html: true })).toBe(
      '<p>Sophie Anne Turner</p><p>Sophie / Anne Turner</p><p>sophie@hf.co.uk</p>'
    );
  });

  it('escapes values in HTML but not in plain text', () => {
    const sender = { name: 'Tom <O’Neil> & Co', address: 'tom@x.co' };
    expect(fillSignature('{{sender.fullName}}', sender, { html: true })).toBe('Tom &lt;O’Neil&gt; &amp; Co');
    expect(fillSignature('{{sender.fullName}}', sender, { html: false })).toBe('Tom <O’Neil> & Co');
  });

  it('leaves the name fields empty when a mailbox has no name', () => {
    expect(senderFields({ address: 'ops@x.co' })).toEqual({
      firstName: '',
      lastName: '',
      fullName: '',
      email: 'ops@x.co',
    });
  });
});

describe('unknownPlaceholders', () => {
  it('reports every token it cannot fill, once each', () => {
    expect(unknownPlaceholders(`${TEMPLATE}{{sender.name}}{{contact.firstName}}{{sender.name}}`)).toEqual([
      '{{sender.name}}',
      '{{contact.firstName}}',
    ]);
    expect(unknownPlaceholders(TEMPLATE)).toEqual([]);
  });
});
