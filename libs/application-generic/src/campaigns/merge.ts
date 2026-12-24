import { textToHtml } from '../mailboxes/signatures/add-signature.js';
import { escapeHtml } from '../mailboxes/signatures/signature-html.js';

// Filling a step's subject and body for one lead. The tags are deliberately few and plain; anything else stays as
// typed, so a customer never finds a tag silently blanked.

export const MERGE_TAGS = ['firstName', 'lastName', 'company', 'openingLines'] as const;
export type MergeTag = (typeof MERGE_TAGS)[number];

export type MergeValues = Partial<Record<MergeTag, string | null | undefined>>;

const TAG = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;

/** Every tag in the text that is not one we fill, so a typo is caught when the campaign is saved. */
export function unknownMergeTags(text: string): string[] {
  const unknown = new Set<string>();
  for (const match of text.matchAll(TAG)) {
    const name = match[1] ?? '';
    if (!(MERGE_TAGS as readonly string[]).includes(name)) unknown.add(name);
  }
  return [...unknown];
}

/** The text with each tag replaced by the lead's value, or by nothing when the lead has none. */
export function mergeText(text: string, values: MergeValues): string {
  return text.replace(TAG, (_whole, name: string) => values[name as MergeTag] ?? '').replace(/[ \t]+$/gm, '');
}

/** The subject stays one line whatever the values hold. */
export function mergeSubject(subject: string, values: MergeValues): string {
  return mergeText(subject, values)
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

/**
 * The body as plain text and as HTML. Values are merged into the text first and the HTML is built from that, so a
 * value can never add markup: the whole merged text is escaped.
 */
export function mergeBody(body: string, values: MergeValues): { text: string; html: string } {
  const text = mergeText(body, values).trim();
  return { text, html: textToHtml(text) };
}

// The opt-out every campaign email ends with: a reply, never a link (decided 9 Nov 2026). A link would name our
// server under the customer's email and share one link domain's reputation across every customer. A reply asking
// to stop is read as an opt-out (libs/application-generic/src/leads/opt-out-reply.ts).
export const OPT_OUT_LINE = 'Not for you? Just reply and let me know, and I won’t email you again.';

/** The short closing opt-out line, in both forms of the body. */
export function withOptOutLine(body: { text: string; html: string }): { text: string; html: string } {
  return {
    text: `${body.text}\n\n${OPT_OUT_LINE}`,
    html: `${body.html}<p style="color:#6b7280;font-size:12px">${escapeHtml(OPT_OUT_LINE)}</p>`,
  };
}
