import { describe, expect, it } from 'vitest';
import { mergeBody, mergeSubject, mergeText, OPT_OUT_LINE, unknownMergeTags, withOptOutLine } from './merge.js';

describe('merge', () => {
  it('fills the known tags and blanks a tag the lead has no value for', () => {
    expect(mergeText('Hi {{firstName}}, {{ company }} {{openingLines}}', { firstName: 'Jane', company: 'Acme' })).toBe(
      'Hi Jane, Acme'
    );
  });

  it('names tags it cannot fill', () => {
    expect(unknownMergeTags('Hi {{firstName}} {{lastname}} {{foo}}')).toEqual(['lastname', 'foo']);
    expect(unknownMergeTags('no tags')).toEqual([]);
  });

  it('escapes a value in the HTML body and keeps the subject on one line', () => {
    const body = mergeBody('Hello {{firstName}}\n\nBye', { firstName: '<script>alert(1)</script>' });
    expect(body.text).toBe('Hello <script>alert(1)</script>\n\nBye');
    expect(body.html).toBe('<p>Hello &lt;script&gt;alert(1)&lt;/script&gt;</p><p>Bye</p>');
    expect(mergeSubject('About {{company}}', { company: 'Acme\r\nBcc: x' })).toBe('About Acme Bcc: x');
  });

  it('ends with the reply-to-opt-out line in both forms, and no link', () => {
    const out = withOptOutLine({ text: 'Hi', html: '<p>Hi</p>' });
    expect(out.text).toBe(`Hi\n\n${OPT_OUT_LINE}`);
    expect(out.html).toContain('Just reply and let me know');
    expect(out.html).not.toContain('<a ');
  });
});
