import { ROUTES } from '@leadoko/ui/constants/routes';

/** The customer page's tabs, one URL each; Overview is the page itself. */
export const CUSTOMER_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'billing', label: 'Billing' },
  { key: 'email-accounts', label: 'Email accounts' },
  { key: 'campaigns', label: 'Campaigns' },
  { key: 'activity', label: 'Activity' },
] as const;

export type CustomerTab = (typeof CUSTOMER_TABS)[number]['key'];

export const isCustomerTab = (value: string): value is CustomerTab => CUSTOMER_TABS.some((tab) => tab.key === value);

export const customerTabHref = (workspaceId: string, tab: CustomerTab) =>
  tab === 'overview' ? ROUTES.adminWorkspace(workspaceId) : ROUTES.adminWorkspaceTab(workspaceId, tab);
