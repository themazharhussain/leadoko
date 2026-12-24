/** The screens of the add-mailbox window, where Back goes from each, and each one's title. */
export type ConnectView =
  | 'pick'
  | 'google'
  | 'microsoft'
  | 'gmail'
  | 'outlook'
  | 'server'
  | 'grant_google'
  | 'grant_microsoft'
  | 'bulk';

export const PARENT_VIEW: Record<ConnectView, ConnectView> = {
  pick: 'pick',
  google: 'pick',
  microsoft: 'pick',
  server: 'pick',
  bulk: 'pick',
  gmail: 'google',
  grant_google: 'google',
  outlook: 'microsoft',
  grant_microsoft: 'microsoft',
};

export const VIEW_TITLE: Record<ConnectView, string> = {
  pick: 'Add an email account',
  google: 'Gmail or Google Workspace',
  microsoft: 'Outlook or Microsoft 365',
  gmail: 'Connect a Gmail account',
  outlook: 'Sign in with Microsoft',
  server: 'Another email provider',
  bulk: 'Bulk import',
  grant_google: 'Every email account in your company',
  grant_microsoft: 'Every email account in your company',
};
