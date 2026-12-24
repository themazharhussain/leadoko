/**
 * Lead finding, as the API returns it (backend libs/briefs/brief-views.ts). Dates are ISO strings.
 */

export type BriefStatus = 'on' | 'paused' | 'dry';
export type LeadMode = 'auto' | 'review';
export type Headcount = '1-10' | '11-50' | '51-200' | '201-500' | '501-1000' | '1001-5000' | '5001-10000' | '10001+';

/** The plan Leadoko made from the brief, in Hunter's filter names. Every field can be edited. */
export type SearchPlan = {
  summary: string;
  filters: {
    industries: string[];
    countries: string[];
    cities: string[];
    headcounts: Headcount[];
    keywords: string[];
    excludeKeywords: string[];
    excludeIndustries: string[];
    companyTypes: string[];
  };
  sliceIndustries: string[];
  sliceRegions: { country: string; city?: string }[];
  sliceHeadcounts: Headcount[];
  targetRoles: { departments: string[]; seniority: ('junior' | 'senior' | 'executive')[]; titles: string[] };
  exclusions: string[];
};

export type BriefCounts = { waiting: number; toReview: number; queued: number; slicesOpen: number; slicesDone: number };

export type Brief = {
  id: string;
  campaignId: string;
  text: string;
  plan: SearchPlan;
  status: BriefStatus;
  pausedReason?: 'customer' | 'monthly_limit' | 'no_campaign';
  mode: LeadMode;
  allowRisky: boolean;
  dailyNeed: number;
  lastRunAt?: string;
  lastNewCompanyAt?: string;
  widenNoticeSentAt?: string;
  createdAt: string;
  counts?: BriefCounts;
};

export type NewBrief = { text: string; campaignId: string; mode?: LeadMode; allowRisky?: boolean };

export type BriefChange = {
  text?: string;
  /** "also include Scotland": the plan is made again with this note. */
  editNote?: string;
  plan?: SearchPlan;
  campaignId?: string;
  mode?: LeadMode;
  allowRisky?: boolean;
  status?: 'on' | 'paused';
};

export type WaitlistStatus = 'waiting' | 'taken' | 'skipped';

export type WaitlistEntry = {
  id: string;
  domain: string;
  name?: string;
  score: number;
  reason: string;
  scored: boolean;
  status: WaitlistStatus;
  skipReason?: string;
  addedAt: string;
  takenAt?: string;
};

export type PickStatus = 'review' | 'queued' | 'dismissed';

export type Pick = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  title?: string;
  companyName?: string;
  companyDomain: string;
  verification: 'valid' | 'risky' | 'invalid' | 'unknown';
  openingLines: string[];
  score: number;
  reason: string;
  status: PickStatus;
  day: string;
  pickedAt: string;
};

export type MorningRun = {
  id: string;
  day: string;
  needed: number;
  taken: number;
  creditsUsed: number;
  checks: number;
  skipped: Record<string, number>;
  stoppedBecause?: string;
};

export type Credits = {
  month: string;
  allowance: number;
  used: number;
  remaining: number;
  /** Company searches started today, against dailyCap. */
  searchesToday: number;
  dailyCap: number;
};
