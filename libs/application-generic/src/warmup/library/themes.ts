import { diceFor } from '../shared/dice.js';
import { REPLY_MAX_TURNS } from '../shared/pattern-limits.js';
import type { Topic } from './topics.js';

// What each new thread is about and how it is written (docs/warmup-patterns.md, Conversation library). Every thread
// is a soft pitch from one unnamed company to another, in the pattern the mailbox will later send for real: each
// request draws its own scenario, tone, opening and length, so threads on one scenario still differ in voice and size.

export const THEMES: readonly { theme: string; topic: Topic }[] = [
  { theme: 'a candidate screening tool pitched to a recruitment agency', topic: 'recruiting' },
  { theme: 'a tool that keeps candidate pipelines warm, pitched to an in-house hiring team', topic: 'recruiting' },
  { theme: 'an interview scheduling helper pitched to a growing agency', topic: 'recruiting' },
  { theme: 'a reference-chasing helper pitched to a busy recruiter', topic: 'recruiting' },
  { theme: 'a job advert writing helper pitched to a hiring manager', topic: 'recruiting' },
  { theme: 'a tool that spots when good candidates go quiet, pitched to an agency owner', topic: 'recruiting' },
  { theme: 'a bookkeeping helper pitched to a small accountancy practice', topic: 'finance' },
  { theme: 'a reporting tool that speeds up month end, pitched to a finance team', topic: 'finance' },
  { theme: 'an expenses tidy-up tool pitched to an operations manager', topic: 'finance' },
  { theme: 'a cash-flow forecasting helper pitched to a small business owner', topic: 'finance' },
  { theme: 'a tool that chases late payments politely, pitched to a finance manager', topic: 'finance' },
  { theme: 'a payroll checking helper pitched to a practice manager', topic: 'finance' },
  { theme: 'a campaign analytics tool pitched to a marketing lead', topic: 'marketing' },
  { theme: 'a tool that spots market trends, pitched to a trends analyst', topic: 'marketing' },
  { theme: 'a social listening helper pitched to a brand manager', topic: 'marketing' },
  { theme: 'a content calendar helper pitched to a small marketing team', topic: 'marketing' },
  { theme: 'a tool that summarises competitor activity, pitched to a marketing director', topic: 'marketing' },
  { theme: 'a newsletter tidy-up tool pitched to a communications manager', topic: 'marketing' },
  { theme: 'a digital check-in tool pitched to a private clinic', topic: 'healthcare' },
  { theme: 'an appointment reminder helper pitched to a dental practice', topic: 'healthcare' },
  { theme: 'a rota helper pitched to a care provider', topic: 'healthcare' },
  { theme: 'a referrals tracking tool pitched to a physiotherapy clinic', topic: 'healthcare' },
  { theme: 'a patient feedback helper pitched to a GP surgery manager', topic: 'healthcare' },
  { theme: 'a stock tracking tool for consumables, pitched to a veterinary practice', topic: 'healthcare' },
  { theme: 'a delivery route planner pitched to a courier firm', topic: 'logistics' },
  { theme: 'a warehouse stock counter pitched to a distributor', topic: 'logistics' },
  { theme: 'a fleet maintenance tracker pitched to a haulage firm', topic: 'logistics' },
  { theme: 'a proof-of-delivery helper pitched to a logistics manager', topic: 'logistics' },
  { theme: 'a tool that predicts busy delivery days, pitched to a depot manager', topic: 'logistics' },
  { theme: 'a driver hours tracker pitched to a transport planner', topic: 'logistics' },
  { theme: 'a contract review helper pitched to a small law firm', topic: 'legal' },
  { theme: 'a case bundling tool pitched to a litigation team', topic: 'legal' },
  { theme: 'a compliance checklist tool pitched to a conveyancing firm', topic: 'legal' },
  { theme: 'a client intake helper pitched to a family law practice', topic: 'legal' },
  { theme: 'a deadline tracking tool pitched to a paralegal team', topic: 'legal' },
  { theme: 'a tool that keeps case notes searchable, pitched to a senior partner', topic: 'legal' },
  { theme: 'a table booking helper pitched to a restaurant group', topic: 'hospitality' },
  { theme: 'a guest messaging tool pitched to a boutique hotel', topic: 'hospitality' },
  { theme: 'an events enquiry helper pitched to a wedding venue', topic: 'hospitality' },
  { theme: 'a rota and shift swap tool pitched to a café owner', topic: 'hospitality' },
  { theme: 'a review reply helper pitched to a guesthouse', topic: 'hospitality' },
  { theme: 'a supplier ordering helper pitched to a pub kitchen', topic: 'hospitality' },
  { theme: 'a meeting notes helper pitched to a busy founder', topic: 'general' },
  { theme: 'a customer feedback tool pitched to a service business', topic: 'general' },
  { theme: 'a simple project tracker pitched to a small consultancy', topic: 'general' },
  { theme: 'an inbox tidying helper pitched to an office manager', topic: 'general' },
  { theme: 'a quoting and estimates helper pitched to a trades business', topic: 'general' },
  { theme: 'a document version tidier pitched to a growing team', topic: 'general' },
] as const;

export const TONES = [
  'confident and friendly',
  'polite and low key',
  'enthusiastic but brief',
  'warm and complimentary',
  'direct and practical',
  'light and a little playful',
] as const;

/** The first line's angle: a specific, believable observation about the recipient's company, never generic flattery. */
export const OPENINGS = [
  'complimenting something the company seems to do well',
  'noting how quickly the company is growing',
  'mentioning an improvement the company recently made',
  'observing how busy their team must be at this time of year',
  'admiring how they look after their customers',
  'noting how fast their team works',
] as const;

export const LENGTHS = [
  'a short pitch with three bullet points, then one-line replies',
  'a medium pitch with three or four bullet points and short replies',
  'a fuller pitch with five bullet points and a brief exchange',
  'a compact pitch with no bullet points, short messages throughout',
] as const;

export type StyleDraw = {
  theme: string;
  topic: Topic;
  tone: (typeof TONES)[number];
  opening: (typeof OPENINGS)[number];
  length: (typeof LENGTHS)[number];
  // Messages after the opening: 1 to 5, so a thread has 2 to 6 messages in all.
  replies: number;
};

/** The scenario, tone, opening, length and reply count for one new thread, fixed by its key. */
export function drawStyle(key: string): StyleDraw {
  const roll = diceFor(`library:${key}`);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)] as T;
  const { theme, topic } = pick(THEMES);
  return {
    theme,
    topic,
    tone: pick(TONES),
    opening: pick(OPENINGS),
    length: pick(LENGTHS),
    replies: 1 + Math.floor(roll() * (REPLY_MAX_TURNS - 1)),
  };
}
