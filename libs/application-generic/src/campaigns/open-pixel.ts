import { escapeHtml } from '../mailboxes/signatures/signature-html.js';

/** A 1x1 transparent GIF: the only thing the pixel route ever answers with. */
export const OPEN_PIXEL_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

/** The email's HTML with the open pixel at the end. */
export function withOpenPixel(html: string, url: string): string {
  return `${html}<img src="${escapeHtml(url)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">`;
}
