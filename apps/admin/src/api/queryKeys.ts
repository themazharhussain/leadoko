/** The admin dashboard's React Query keys. Never shared with the customer dashboard. */
export const adminKeys = {
  all: ['admin'] as const,
  overview: () => [...adminKeys.all, 'overview'] as const,
  workspaces: () => [...adminKeys.all, 'workspaces'] as const,
  workspace: (workspaceId: string) => [...adminKeys.workspaces(), workspaceId] as const,
  mailboxes: () => [...adminKeys.all, 'mailboxes'] as const,
  mailbox: (mailboxId: string) => [...adminKeys.mailboxes(), mailboxId] as const,
  mailboxStats: (mailboxId: string) => [...adminKeys.mailbox(mailboxId), 'stats'] as const,
  mailboxSignature: (mailboxId: string) => [...adminKeys.mailbox(mailboxId), 'signature'] as const,
  alerts: () => [...adminKeys.all, 'alerts'] as const,
  domains: () => [...adminKeys.all, 'domains'] as const,
  auditLog: () => [...adminKeys.all, 'audit-log'] as const,
  campaigns: () => [...adminKeys.all, 'campaigns'] as const,
  jobs: () => [...adminKeys.all, 'jobs'] as const,
  usage: () => [...adminKeys.all, 'usage'] as const,
  controls: () => [...adminKeys.all, 'controls'] as const,
  staff: () => [...adminKeys.all, 'staff'] as const,
};
