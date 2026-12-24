'use client';

import { useMe } from '@leadoko/ui/auth/hooks/useMe';
import FacetedFilter from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import PagedList, { type PagedEmpty } from '@leadoko/ui/components/ui/PagedList';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Panel from '@leadoko/ui/components/ui/Panel';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { usePeekCount } from '@leadoko/ui/hooks/usePeekCount';
import { firstName, formatGreeting, formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useInterestedSummary, useTalkCount } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import { listReplies } from '@/api/repliesApi';
import { getOverview } from '@/api/statsApi';
import type { Reply, ReplyFilter } from '@/types/types';
import YesCard from './YesCard';

const STATUS_OPTIONS = [
  { value: 'new', label: 'Waiting for you' },
  { value: 'handled', label: 'Already replied to' },
];

/** Everyone who wants to talk, one card each. Reply in place, or say you've dealt with it. */
export default function InterestedPage() {
  const { data: me } = useMe();
  const talk = useTalkCount();
  const done = usePeekCount(workspaceKeys.replies(), listReplies, { status: 'handled' });
  const [status, setStatus] = useState<ReplyFilter>('new');

  return (
    <>
      <PageTitle title={`${formatGreeting()}${me ? `, ${firstName(me.user.name)}` : ''}.`}>
        {talk.label ? (
          <>
            <b className="text-brand-strong">
              {talk.label} {talk.count === 1 ? 'person is' : 'people are'}
            </b>{' '}
            interested in talking to you.
          </>
        ) : (
          'No new interest yet. As soon as someone wants to talk, they’ll appear here.'
        )}
      </PageTitle>
      <Summary handled={done.count} />
      <ListToolbar active={status !== 'new'} onReset={() => setStatus('new')}>
        <FacetedFilter
          title="Status"
          options={STATUS_OPTIONS.map((option) => ({
            ...option,
            count: option.value === 'new' ? (talk.label ?? undefined) : (done.label ?? undefined),
          }))}
          value={status}
          // Clearing the filter goes back to the people waiting for an answer.
          onChange={(value) => setStatus(value === 'handled' ? 'handled' : 'new')}
        />
      </ListToolbar>
      <Replies
        key={status}
        status={status}
        empty={
          status === 'new'
            ? { title: 'You’re all caught up', text: 'We’ll tell you the moment someone says yes.', art: 'inbox' }
            : { title: 'Nobody yet', text: 'People you reply to appear here.', art: 'inbox' }
        }
      />
      <MonthNote />
    </>
  );
}

/** Real numbers only. Opens are only counted per campaign, when a campaign asks for it; nothing here is guessed. */
function Summary({ handled }: { handled: number }) {
  const { data } = useInterestedSummary();
  if (!data) return null;
  return (
    <StatStrip
      stats={[
        { label: 'Interested', value: formatNumber(data.interested + handled), hot: true },
        { label: 'Emails sent', value: formatNumber(data.emailsSent) },
        { label: 'Opened', value: 'Off', quiet: true },
        { label: 'Handled for you', value: formatNumber(data.handledForYou) },
      ]}
    />
  );
}

type RepliesProps = { status: ReplyFilter; empty: PagedEmpty };

function Replies({ status, empty }: RepliesProps) {
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const list = usePagedList<Reply>({ queryKey: workspaceKeys.replies(), fetchPage: listReplies, filters: { status } });

  return (
    <PagedList list={list} empty={empty}>
      {(replies) => (
        <div className="grid gap-3">
          {replies.map((reply) => (
            <YesCard
              key={reply.id}
              reply={reply}
              replying={replyingTo === reply.id}
              onReply={(open) => setReplyingTo(open ? reply.id : null)}
            />
          ))}
        </div>
      )}
    </PagedList>
  );
}

function MonthNote() {
  const { data: overview } = useQuery({ queryKey: workspaceKeys.overview(), queryFn: getOverview });
  if (!overview) return null;
  const sent = overview.thisMonth;
  return (
    <Panel className="px-5 py-4 text-[15px] text-muted">
      This month we’ve sent <b className="text-ink">{formatNumber(sent)} emails</b> for you. Everyone who said no thanks
      or was away has been looked after. You don’t need to do anything.
    </Panel>
  );
}
