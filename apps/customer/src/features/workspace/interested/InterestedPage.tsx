'use client';

import { useMe } from '@leadoko/ui/auth/hooks/useMe';
import PagedList, { type PagedEmpty } from '@leadoko/ui/components/ui/PagedList';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Panel from '@leadoko/ui/components/ui/Panel';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { usePeekCount } from '@leadoko/ui/hooks/usePeekCount';
import { firstName, formatGreeting, formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { workspaceKeys } from '../data/queryKeys';
import { listReplies } from '../data/repliesApi';
import { getOverview } from '../data/statsApi';
import type { Reply, ReplyFilter } from '../data/types';
import { useInterestedSummary, useTalkCount } from '../shared/queries';
import YesCard from './YesCard';

/** Everyone who wants to talk, one card each. Reply in place, or say you've dealt with it. */
export default function InterestedPage() {
  const { data: me } = useMe();
  const talk = useTalkCount();
  const done = usePeekCount(workspaceKeys.replies(), listReplies, { status: 'handled' });

  return (
    <>
      <PageTitle title={`${formatGreeting()}${me ? `, ${firstName(me.user.name)}` : ''}.`}>
        {talk.label ? (
          <>
            <b className="text-red-ink">
              {talk.label} {talk.count === 1 ? 'person is' : 'people are'}
            </b>{' '}
            interested in talking to you.
          </>
        ) : (
          'No new interest yet. As soon as someone wants to talk, they’ll appear here.'
        )}
      </PageTitle>
      <Summary handled={done.count} />
      <Replies
        status="new"
        empty={{ title: 'You’re all caught up', text: 'We’ll tell you the moment someone says yes.', art: 'inbox' }}
      />
      <AlreadyReplied count={done.count} label={done.label} />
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

function AlreadyReplied({ count, label }: { count: number; label: string | null }) {
  const [shown, setShown] = useState(false);
  if (!count) return null;

  return (
    <>
      <TextButton onClick={() => setShown(!shown)}>
        {shown ? 'Hide' : 'Show'} people you’ve already replied to ({label})
      </TextButton>
      {shown ? (
        <Replies
          status="handled"
          empty={{ title: 'Nobody yet', text: 'People you reply to appear here.', art: 'inbox' }}
        />
      ) : null}
    </>
  );
}

function MonthNote() {
  const { data: overview } = useQuery({ queryKey: workspaceKeys.overview(), queryFn: getOverview });
  if (!overview) return null;
  const sent = overview.thisMonth.warmup + overview.thisMonth.cold;
  return (
    <Panel className="px-5 py-4 text-[15px] text-muted">
      This month we’ve sent <b className="text-ink">{formatNumber(sent)} emails</b> for you. Everyone who said no thanks
      or was away has been looked after. You don’t need to do anything.
    </Panel>
  );
}
