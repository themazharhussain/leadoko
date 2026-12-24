const segment = (id: string) => encodeURIComponent(id);

/**
 * Leadoko is three Next.js apps: the public website, the customer dashboard and the admin dashboard.
 * Each app sets NEXT_PUBLIC_LEADOKO_APP (next.config.ts). A path in the same app stays relative, so
 * navigation is client side; a path in another app becomes a full URL on that app's address.
 */
export type LeadokoApp = 'web' | 'customer' | 'admin';

const trim = (url: string) => url.replace(/\/+$/, '');

export const APP_URLS: Record<LeadokoApp, string> = {
  web: trim(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  customer: trim(process.env.NEXT_PUBLIC_CUSTOMER_URL ?? 'http://localhost:3002'),
  admin: trim(process.env.NEXT_PUBLIC_ADMIN_URL ?? 'http://localhost:3003'),
};

export const CURRENT_APP = (process.env.NEXT_PUBLIC_LEADOKO_APP ?? 'web') as LeadokoApp;

const inApp =
  (app: LeadokoApp) =>
  (path: string): string =>
    app === CURRENT_APP ? path : `${APP_URLS[app]}${path}`;
const web = inApp('web');
const customer = inApp('customer');
const admin = inApp('admin');

/** Every in-app path lives here. Never hardcode a path string at a call site. */
export const ROUTES = {
  home: web('/'),
  howItWorks: web('/#how'),
  pricing: web('/#pricing'),
  faq: web('/#faq'),
  signIn: customer('/login'),
  signUp: customer('/signup'),
  terms: web('/terms'),
  privacy: web('/privacy'),
  cookies: web('/cookies'),
  refunds: web('/refunds'),

  // Customer dashboard
  interested: customer('/interested'),
  /** Shown once, straight after sign up: the empty "send your first kite" state. */
  welcome: customer('/interested?welcome=1'),
  campaigns: customer('/campaigns'),
  newCampaign: customer('/campaigns/new'),
  campaign: (campaignId: string) => customer(`/campaigns/${segment(campaignId)}`),
  campaignEmails: (campaignId: string) => customer(`/campaigns/${segment(campaignId)}/emails`),
  campaignSettings: (campaignId: string) => customer(`/campaigns/${segment(campaignId)}/settings`),
  savedEmails: customer('/campaigns/saved-emails'),
  savedEmail: (templateId: string) => customer(`/campaigns/saved-emails/${segment(templateId)}`),
  contacts: customer('/contacts'),
  doNotContact: customer('/contacts/do-not-contact'),
  doNotContactList: (listId: string) => customer(`/contacts/do-not-contact/${segment(listId)}`),
  settings: customer('/settings'),
  emailAccounts: customer('/email-accounts'),
  websites: customer('/email-accounts/websites'),
  emailAccountsPlan: customer('/email-accounts/plan'),
  invoices: customer('/settings/invoices'),
  team: customer('/settings/team'),
  business: customer('/settings/business'),

  // Admin dashboard (Leadoko staff only)
  admin: admin('/admin'),
  adminWorkspaces: admin('/admin/workspaces'),
  adminWorkspace: (workspaceId: string) => admin(`/admin/workspaces/${segment(workspaceId)}`),
  adminWorkspaceTab: (workspaceId: string, tab: string) =>
    admin(`/admin/workspaces/${segment(workspaceId)}/${segment(tab)}`),
  adminCampaigns: admin('/admin/campaigns'),
  adminMailboxes: admin('/admin/mailboxes'),
  /** Email accounts of one workspace. */
  adminMailboxesFor: (workspaceId: string) => admin(`/admin/mailboxes?workspace=${segment(workspaceId)}`),
  adminMailboxesNeedingHelp: admin('/admin/mailboxes?status=reconnect'),
  /** One inbox, seed or client: its warm-up and last 30 days. */
  adminMailbox: (mailboxId: string) => admin(`/admin/mailboxes/${segment(mailboxId)}`),
  adminAlerts: admin('/admin/alerts'),
  adminSeeds: admin('/admin/seeds'),
  adminDomains: admin('/admin/domains'),
  adminDomainsFailing: admin('/admin/domains?status=failing'),
  adminJobs: admin('/admin/jobs'),
  adminSwitches: admin('/admin/switches'),
  adminAuditLog: admin('/admin/audit-log'),
  adminCredits: admin('/admin/credits'),
  adminSuperAdmins: admin('/admin/super-admins'),
} as const;
