// 'reserve' and 'refund' are company credits from before emails were counted; kept so old rows still read.
export const ALLOWANCE_MOVES = ['email', 'email_back', 'pack', 'reset', 'reserve', 'refund'] as const;
export type AllowanceMove = (typeof ALLOWANCE_MOVES)[number];
