import StatusTag, { type StatusTone } from '@leadoko/ui/components/ui/StatusTag';
import type { ReplyLabel } from '@/types/types';

// Red is kept for good news only (LEADOKO_DEV_BRIEF.md), so only "Wants to talk" is red.
const TAGS: Record<Exclude<ReplyLabel, 'other'>, { text: string; tone: StatusTone }> = {
  interested: { text: 'Wants to talk', tone: 'hot' },
  later: { text: 'Maybe later', tone: 'waiting' },
  not_interested: { text: 'Not interested', tone: 'neutral' },
  opted_out: { text: 'Asked to stop', tone: 'neutral' },
};

/** What the person wants, in a word or two. A reply we could not place gets no tag: it simply needs reading. */
export default function ReplyLabelTag({ label }: { label: ReplyLabel }) {
  if (label === 'other') return null;
  const tag = TAGS[label];
  return <StatusTag tone={tag.tone}>{tag.text}</StatusTag>;
}
