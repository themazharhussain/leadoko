import type { AppConfig } from '../config/config.js';

// The links every email carries, built from the apps' addresses in the settings: dashboard pages on the customer
// app, help and legal pages on the public website.

export type EmailContext = { webUrl: string; customerUrl: string };

export const LOGO_URL = 'https://www.example.com/brand/leadoko-logo.png';

export type FooterLinks = { app: string; logo: string; help: string; terms: string; privacy: string };

export function emailContextFrom(config: Pick<AppConfig, 'WEB_URL' | 'CUSTOMER_URL'>): EmailContext {
  return { webUrl: config.WEB_URL, customerUrl: config.CUSTOMER_URL };
}

/** A customer dashboard page as a full link, e.g. appLink(context, '/email-accounts'). */
export function appLink(context: EmailContext, path: string): string {
  return `${context.customerUrl.replace(/\/+$/, '')}${path}`;
}

/** A public website page as a full link, e.g. siteLink(context, '/terms'). */
export function siteLink(context: EmailContext, path: string): string {
  return `${context.webUrl.replace(/\/+$/, '')}${path}`;
}

export function footerLinks(context: EmailContext): FooterLinks {
  return {
    app: appLink(context, '/'),
    // One fixed address on the live website (frontend public/brand), the same in every environment, so a mail client
    // can always load it; a laptop's localhost address would show a broken image.
    logo: LOGO_URL,
    // The quick answers on the home page; every email also says a reply reaches a real person.
    help: siteLink(context, '/#faq'),
    terms: siteLink(context, '/terms'),
    privacy: siteLink(context, '/privacy'),
  };
}
