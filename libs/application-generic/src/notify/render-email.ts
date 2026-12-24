import { readFileSync } from 'node:fs';
import Handlebars from 'handlebars';
import { COMPANY } from './company.js';
import { appLink, type EmailContext, footerLinks } from './email-links.js';
import { EMAIL_SUBJECTS, type EmailName, type EmailValues } from './email-subjects.js';
import type { SystemEmail } from './system-mailer.js';

// One email for one person: emails/<name>.hbs inside emails/layout/layout.hbs, with the shared header, footer and
// button, and its subject from email-subjects.ts. Handlebars escapes every {{value}}, so text from a customer or a
// provider can never become HTML; only the body, already rendered, goes into the layout unescaped ({{{body}}}).

const EMAILS = new URL('emails/', import.meta.url);

// One Handlebars of our own, so the partials never leak into another use of the library.
const handlebars = Handlebars.create();
for (const part of ['header', 'footer', 'button']) handlebars.registerPartial(part, readTemplate(`layout/${part}.hbs`));
const layout = handlebars.compile(readTemplate('layout/layout.hbs'));
const bodies = new Map<EmailName, Handlebars.TemplateDelegate>();

export function renderEmail<Name extends EmailName>(
  name: Name,
  to: string,
  values: EmailValues[Name],
  context: EmailContext
): SystemEmail {
  const data = { ...commonValues(context), ...values };
  // A subject is plain text, not HTML, so it is filled without escaping.
  const subject = handlebars.compile(EMAIL_SUBJECTS[name].subject, { noEscape: true })(data);
  const preheader = handlebars.compile(EMAIL_SUBJECTS[name].preview, { noEscape: true })(data);
  const html = layout({ ...data, subject, preheader, body: bodyOf(name)(data) });
  return { to, subject, html, text: htmlToText(html) };
}

function bodyOf(name: EmailName): Handlebars.TemplateDelegate {
  const cached = bodies.get(name);
  if (cached) return cached;
  const body = handlebars.compile(readTemplate(`${name}.hbs`));
  bodies.set(name, body);
  return body;
}

// What every email can use without being given it: our links, the app pages the buttons open, and the company.
function commonValues(context: EmailContext): Record<string, string> {
  const links = footerLinks(context);
  return {
    logo_src: links.logo,
    app_url: links.app,
    help_url: links.help,
    terms_url: links.terms,
    privacy_url: links.privacy,
    dashboard_url: appLink(context, '/interested'),
    needs_you_url: appLink(context, '/interested'),
    campaigns_url: appLink(context, '/campaigns/new'),
    email_accounts_url: appLink(context, '/email-accounts'),
    billing_url: appLink(context, '/settings'),
    company_legal_name: COMPANY.legalName,
    company_address: COMPANY.address,
    company_vat_number: COMPANY.vatNumber,
  };
}

function readTemplate(file: string): string {
  return readFileSync(new URL(file, EMAILS), 'utf8');
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  middot: '·',
  rsaquo: '›',
  ldquo: '“',
  rdquo: '”',
  pound: '£',
  zwnj: '',
};

/** The plain-text part: the same words, links written out after their label. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<head[\s\S]*?<\/head>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      // The hidden preview line is padding for the inbox list, not part of the message.
      .replace(/<div style="display:none[\s\S]*?<\/div>/i, '')
      .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_all, href: string, label: string) => {
        const words = label.replace(/<[^>]+>/g, '').trim();
        // A link shown as its own address is written once; any other link goes after its label.
        if (!words || words === href) return href;
        return `${words}: ${href}`;
      })
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|h1|h2|tr|div|table)>/gi, '\n')
      .replace(/<\/td>/gi, ' ')
      .replace(/<[^>]+>/g, '')
  )
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_all, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_all, code: string) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all);
}
