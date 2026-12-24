import sanitizeHtml from 'sanitize-html';

// A mailbox signature is customer HTML that we later put in front of strangers (docs/signature.md), so it is cleaned
// to what mail clients render, and it always has a plain-text copy for the text part of every email.

export const SIGNATURE_HTML_MAX = 20_000;
export const SIGNATURE_TEXT_MAX = 10_000;

// What Gmail, Outlook and the editors people copy signatures from actually produce. No forms, scripts, frames or
// embedded documents.
const ALLOWED_TAGS = [
  'p',
  'br',
  'div',
  'span',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'small',
  'font',
  'a',
  'img',
  'hr',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
];
// Any style value, as long as it cannot load anything or run anything.
const SAFE_STYLE = [/^(?!.*(url\s*\(|expression|javascript:|@import)).*$/i];
const STYLE_PROPERTIES = [
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-align',
  'line-height',
  'letter-spacing',
  'vertical-align',
  'display',
  'width',
  'height',
  'max-width',
  'margin',
  'margin-top',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'padding',
  'padding-top',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'border',
  'border-top',
  'border-bottom',
  'border-left',
  'border-right',
  'border-collapse',
  'border-radius',
];

const CLEAN_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    '*': ['style'],
    a: ['href', 'title'],
    img: ['src', 'alt', 'width', 'height'],
    font: ['color', 'size', 'face'],
    table: ['cellpadding', 'cellspacing', 'border', 'width'],
    td: ['colspan', 'rowspan', 'width', 'valign', 'align'],
    th: ['colspan', 'rowspan', 'width', 'valign', 'align'],
  },
  allowedStyles: { '*': Object.fromEntries(STYLE_PROPERTIES.map((property) => [property, SAFE_STYLE])) },
  allowedSchemes: ['https', 'http', 'mailto', 'tel'],
  // A logo must be a public picture: data: images bloat every email and cid: images are not ours to send.
  allowedSchemesByTag: { img: ['https', 'http'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
};

/** The signature with everything a mail client should not run or load removed, or '' when nothing is left. */
export function cleanSignatureHtml(html: string): string {
  const cleaned = sanitizeHtml(html, CLEAN_OPTIONS).trim();
  const hasContent = signatureText(cleaned) !== '' || /<img\b/i.test(cleaned);
  return hasContent ? cleaned : '';
}

/**
 * The plain-text copy: line breaks where the HTML breaks lines, and a link's address after its words, so a reader
 * of the text part can still reach it. Takes cleaned HTML.
 */
export function signatureText(html: string): string {
  const marked = html
    .replace(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_match, href: string, inner: string) =>
      linkText(decodeEscapes(href), inner)
    )
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|table|ul|ol|h[1-6])>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ');
  return tidyText(decodeEscapes(sanitizeHtml(marked, { allowedTags: [], allowedAttributes: {} })));
}

/** A plain-text signature (a bulk import column) as HTML: escaped, one line per line. */
export function textToSignatureHtml(text: string): string {
  return tidyText(text)
    .split('\n')
    .map((line) => escapeHtml(line))
    .join('<br>');
}

/** What a mailbox signs with until someone writes or imports a signature (docs/signature.md). */
export function defaultSignature(name: string | undefined): { html: string; text: string } {
  const signer = name?.trim();
  if (!signer) return { html: '<p>Best regards,</p>', text: 'Best regards,' };
  return { html: `<p>Best regards,</p><p>${escapeHtml(signer)}</p>`, text: `Best regards,\n${signer}` };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// "Visit us" pointing at a website reads "Visit us (https://...)"; a link whose words already show where it goes, or
// a phone number (written however the person likes), stays as its words.
function linkText(href: string, inner: string): string {
  const words = tidyText(decodeEscapes(sanitizeHtml(inner, { allowedTags: [], allowedAttributes: {} })));
  const address = href.replace(/^(mailto|tel):/i, '');
  if (!words) return address;
  if (!href || /^tel:/i.test(href) || bare(words) === bare(address)) return words;
  return `${words} (${address})`;
}

function bare(link: string): string {
  return link
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/$/, '');
}

// sanitize-html escapes these five in text it returns; the text part wants the characters themselves.
function decodeEscapes(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
