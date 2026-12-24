import { ROUTES } from '@leadoko/ui/constants/routes';

/** What a page's count measures; the counts come from `useAdminCounts`. */
export type CountKey = 'alerts' | 'reconnect' | 'failing' | 'failures';

export type AdminPage = { href: string; label: string; count?: CountKey };

export type AdminGroup = { label: string; pages: readonly AdminPage[] };

/** Four places in the sidebar. Each groups a few pages, shown as tabs under the page title. */
export const ADMIN_GROUPS = {
  today: {
    label: 'Today',
    pages: [
      { href: ROUTES.admin, label: 'Today' },
      { href: ROUTES.adminAlerts, label: 'Alerts', count: 'alerts' },
    ],
  },
  customers: {
    label: 'Customers',
    pages: [
      { href: ROUTES.adminWorkspaces, label: 'Workspaces' },
      { href: ROUTES.adminCampaigns, label: 'Campaigns' },
    ],
  },
  sending: {
    label: 'Sending',
    pages: [
      { href: ROUTES.adminMailboxes, label: 'Email accounts', count: 'reconnect' },
      { href: ROUTES.adminSeeds, label: 'Seed accounts' },
      { href: ROUTES.adminDomains, label: 'Domains', count: 'failing' },
    ],
  },
  system: {
    label: 'System',
    pages: [
      { href: ROUTES.adminJobs, label: 'Jobs and errors', count: 'failures' },
      { href: ROUTES.adminSwitches, label: 'Switches' },
      { href: ROUTES.adminCredits, label: 'Credits' },
      { href: ROUTES.adminAuditLog, label: 'Audit log' },
      { href: ROUTES.adminSuperAdmins, label: 'Super admins' },
    ],
  },
} as const satisfies Record<string, AdminGroup>;

export type AdminGroupKey = keyof typeof ADMIN_GROUPS;
