// 'upload': a list the customer uploaded (existing customers, old customers). 'hand': the one list that collects
// entries typed in one at a time; a workspace has at most one.
export const SUPPRESSION_LIST_SOURCES = ['upload', 'hand'] as const;
export type SuppressionListSource = (typeof SUPPRESSION_LIST_SOURCES)[number];
