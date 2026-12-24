/** The screens of the add-seed window, where Back goes from each, and each one's title. Mirrors the customer flow. */
export type SeedView = 'pick' | 'google' | 'microsoft' | 'gmail' | 'outlook' | 'grant_google' | 'grant_microsoft';

export const PARENT_VIEW: Record<SeedView, SeedView> = {
  pick: 'pick',
  google: 'pick',
  microsoft: 'pick',
  gmail: 'google',
  grant_google: 'google',
  outlook: 'microsoft',
  grant_microsoft: 'microsoft',
};

export const VIEW_TITLE: Record<SeedView, string> = {
  pick: 'Add seed accounts',
  google: 'Gmail or Google Workspace',
  microsoft: 'Outlook or Microsoft 365',
  gmail: 'Connect a Google seed',
  outlook: 'Sign in with Microsoft',
  grant_google: 'Every seed in the company',
  grant_microsoft: 'Every seed in the company',
};
