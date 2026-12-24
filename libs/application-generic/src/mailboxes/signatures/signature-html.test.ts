import { describe, expect, it } from 'vitest';
import { cleanSignatureHtml, defaultSignature, signatureText, textToSignatureHtml } from './signature-html.js';

// A Gmail signature as Gmail stores it: a table, inline styles, a hosted logo and links.
const GMAIL =
  '<div dir="ltr"><table cellpadding="0" style="border-collapse:collapse"><tbody><tr>' +
  '<td style="padding-right:12px"><img src="https://lh3.googleusercontent.com/logo.png" width="64" alt="Harbour &amp; Finch"></td>' +
  '<td><b>Sophie Turner</b><br><span style="color:#666666;font-size:12px">Office Manager</span><br>' +
  '<a href="https://harbourfinch.co.uk" target="_blank">harbourfinch.co.uk</a> | <a href="tel:+441179000000">0117 900 0000</a>' +
  '</td></tr></tbody></table></div>';

describe('cleanSignatureHtml', () => {
  it('keeps what mail clients show: tables, inline styles, hosted logos, links', () => {
    const cleaned = cleanSignatureHtml(GMAIL);
    expect(cleaned).toContain('<img src="https://lh3.googleusercontent.com/logo.png" width="64"');
    expect(cleaned).toContain('<span style="color:#666666;font-size:12px">Office Manager</span>');
    expect(cleaned).toContain('<a href="tel:+441179000000">');
    expect(cleaned).not.toContain('target=');
    expect(cleaned).not.toContain('dir=');
  });

  it.each([
    ['a script', '<p>Sophie</p><script>alert(1)</script>', '<p>Sophie</p>'],
    ['an event handler', '<img src="https://x.co/a.png" onerror="alert(1)">', '<img src="https://x.co/a.png" />'],
    ['a javascript: link', '<a href="javascript:alert(1)">Sophie</a>', '<a>Sophie</a>'],
    ['a style that loads a picture', '<p style="border-top:url(https://x.co/t.gif)">S</p>', '<p>S</p>'],
    ['a style we do not allow', '<p style="position:fixed;color:red">S</p>', '<p style="color:red">S</p>'],
    ['a data: picture', '<p>S</p><img src="data:image/png;base64,AAAA">', '<p>S</p><img />'],
    ['a form', '<form action="https://x.co"><input name="p"></form><p>S</p>', '<p>S</p>'],
    ['an iframe', '<iframe src="https://x.co"></iframe><p>S</p>', '<p>S</p>'],
    ['a stylesheet', '<style>p{color:red}</style><p>S</p>', '<p>S</p>'],
  ])('removes %s', (_case, html, expected) => {
    expect(cleanSignatureHtml(html)).toBe(expected);
  });

  it('keeps a picture-only signature and treats an empty one as no signature', () => {
    expect(cleanSignatureHtml('<img src="https://x.co/logo.png">')).toBe('<img src="https://x.co/logo.png" />');
    expect(cleanSignatureHtml('<p> </p><br><div></div>')).toBe('');
    expect(cleanSignatureHtml('<script>alert(1)</script>')).toBe('');
  });
});

describe('signatureText', () => {
  it('breaks lines where the HTML does and keeps link addresses', () => {
    expect(signatureText(cleanSignatureHtml(GMAIL))).toBe(
      'Sophie Turner\nOffice Manager\nharbourfinch.co.uk | 0117 900 0000'
    );
    expect(signatureText('<p>Visit <a href="https://acme.co.uk/about?a=1&amp;b=2">our site</a></p>')).toBe(
      'Visit our site (https://acme.co.uk/about?a=1&b=2)'
    );
    expect(signatureText('<a href="mailto:anna@acme.co.uk">Email me</a>')).toBe('Email me (anna@acme.co.uk)');
    expect(signatureText('<a href="https://www.acme.co.uk/">acme.co.uk</a>')).toBe('acme.co.uk');
  });

  it('writes characters, not HTML escapes, and squeezes blank lines', () => {
    expect(signatureText('<p>Harbour &amp; Finch &lt;Bristol&gt;</p><p></p><p></p><p></p><p>&quot;Hi&quot;</p>')).toBe(
      'Harbour & Finch <Bristol>\n\n"Hi"'
    );
  });
});

describe('textToSignatureHtml and defaultSignature', () => {
  it('escapes plain text and keeps its lines', () => {
    expect(textToSignatureHtml('Sophie <Office>\r\nHarbour & Finch')).toBe(
      'Sophie &lt;Office&gt;<br>Harbour &amp; Finch'
    );
  });

  it('signs with the name, escaped, or just the sign-off without one', () => {
    expect(defaultSignature('Ann <b>')).toEqual({
      html: '<p>Best regards,</p><p>Ann &lt;b&gt;</p>',
      text: 'Best regards,\nAnn <b>',
    });
    expect(defaultSignature('  ')).toEqual({ html: '<p>Best regards,</p>', text: 'Best regards,' });
  });
});
