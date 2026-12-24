export const PLACEMENTS = ['inbox', 'tab', 'spam', 'missing'] as const;
export type Placement = (typeof PLACEMENTS)[number];
