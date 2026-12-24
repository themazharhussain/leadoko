import type { CampaignStep } from '../../data/types';

/** Follow-ups go in the same thread on day 3, 5 and 7 after the first email (backend FOLLOW_UP_OFFSET_DAYS). */
export const FOLLOW_UP_OFFSET_DAYS = [3, 5, 7] as const;
export const MAX_STEPS = 1 + FOLLOW_UP_OFFSET_DAYS.length;

const FOLLOW_UP_BODIES = [
  'Hi {{firstName}},\n\nJust floating this back up in case it got buried. Worth a quick chat?',
  'Hi {{firstName}},\n\nOne more go from me. Happy to send a one page summary if that is easier than a call.',
  'Hi {{firstName}},\n\nLast note from me. If now is not the right time, no problem at all. Just say and I will stop here.',
];

/** A new campaign's sequence: a blank first email and three ready-written follow-ups. */
export function defaultSteps(): CampaignStep[] {
  return [
    { subject: '', body: '', offsetDays: 0 },
    ...FOLLOW_UP_OFFSET_DAYS.map((offsetDays, index) => ({
      subject: '',
      body: FOLLOW_UP_BODIES[index] ?? '',
      offsetDays,
    })),
  ];
}
