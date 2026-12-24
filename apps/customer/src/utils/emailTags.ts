import type { ReactNode } from 'react';
import { createElement } from 'react';
import type { Lead } from '@/types/types';

/**
 * Personal tags a customer can put in an email: the API's merge tags (libs/campaigns/merge.ts), which it fills per
 * person when it sends, so {{firstName}} becomes Hannah, Dev or Sam. Anything else is refused when saved.
 */
export const EMAIL_TAGS = [
  { tag: '{{firstName}}', label: 'Add their first name' },
  { tag: '{{company}}', label: 'Add their company name' },
] as const;

// What each tag reads as in a preview when the person's own value is not known.
const TAG_WORDS: Record<string, string> = {
  firstName: 'their first name',
  lastName: 'their last name',
  company: 'their company',
  openingLines: 'a line or two written for them',
};

/** Put `tag` where the cursor is, with a space before it if needed. Returns the new text and cursor position. */
export function insertAtCursor(
  text: string,
  tag: string,
  start: number,
  end: number
): { text: string; cursor: number } {
  const before = text.slice(0, start);
  const pad = before && !/\s$/.test(before) ? ' ' : '';
  const inserted = `${before}${pad}${tag}`;

  return { text: inserted + text.slice(end), cursor: inserted.length };
}

/** The tags as plain words, for a card: "[their first name]". */
export function plainTags(text: string): string {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => (TAG_WORDS[key] ? `[${TAG_WORDS[key]}]` : whole));
}

/** The tags filled in for one person and highlighted, as React text (never HTML). */
export function fillTags(text: string, person: Lead | null): ReactNode[] {
  const values: Record<string, string | undefined> = {
    firstName: person?.firstName,
    lastName: person?.lastName,
    company: person?.companyName,
  };
  return text.split(/(\{\{\w+\}\})/).map((part, index) => {
    const key = part.match(/^\{\{(\w+)\}\}$/)?.[1];
    if (!key) return part;
    const word = values[key] || TAG_WORDS[key] || key;
    return createElement(
      'mark',
      { key: `${index}-${key}`, className: 'rounded-sm bg-mail-mark px-0.5 text-inherit' },
      word
    );
  });
}
