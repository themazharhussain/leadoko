'use client';

import Avatar from '@leadoko/ui/components/ui/Avatar';
import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Panel from '@leadoko/ui/components/ui/Panel';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import { formatWhen } from '@leadoko/ui/utils/format';
import { useId } from 'react';
import MessageBox from '@/components/MessageBox';
import type { Reply } from '@/types/types';
import ReplyLabelTag from './ReplyLabelTag';
import { useReplyActions } from './useReplyActions';

type YesCardProps = {
  reply: Reply;
  /** The reply box is open on this card (only one at a time). */
  replying: boolean;
  onReply: (open: boolean) => void;
};

/** One person who wants to talk: who, what they said, then Reply (opens in place) or "I've dealt with this". */
export default function YesCard({ reply, replying, onReply }: YesCardProps) {
  const id = useId();
  const actions = useReplyActions(reply, () => onReply(false));

  return (
    <Panel className="grid gap-3 px-5 py-[18px] max-[760px]:py-[22px]">
      <div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-4 max-[760px]:grid-cols-[48px_minmax(0,1fr)]">
        <Avatar name={reply.name} tone="hot" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-base leading-[1.25]">{reply.name}</span>
            {reply.label && <ReplyLabelTag label={reply.label} />}
          </div>
          <div className="text-muted text-sm">{reply.org}</div>
        </div>
        <time className="whitespace-nowrap text-[13px] text-muted max-[760px]:col-start-2">
          {formatWhen(reply.receivedAt)}
        </time>
      </div>
      <p className="text-[17px] leading-normal">“{reply.message}”</p>
      {reply.label === 'opted_out' && !reply.handled && (
        <p className="text-muted text-sm">We won’t email them again. You don’t need to do anything.</p>
      )}

      {reply.handled ? (
        <p className="text-muted text-sm">
          {reply.answeredAt ? `You replied to ${actions.name}.` : 'You’ve dealt with this one.'}
        </p>
      ) : replying ? (
        <div className="grid gap-2.5 border-line border-t pt-3.5">
          <details className="group">
            <summary className="cursor-pointer font-bold text-[15px] text-muted group-open:mb-2.5">
              See the email you sent
            </summary>
            <MessageBox quiet>
              <small className="mb-2 block text-mail-muted text-xs">You · about “{reply.campaignName}”</small>
              {`${reply.sentEmail.subject}\n\n${reply.sentEmail.body}`}
            </MessageBox>
          </details>
          <Field htmlFor={id} label={`Your reply to ${actions.name}`} error={actions.error}>
            <TextArea
              id={id}
              autoFocus
              value={actions.body}
              invalid={Boolean(actions.error)}
              placeholder={`Write your reply to ${actions.name}…`}
              onChange={(event) => actions.setBody(event.target.value)}
              className="min-h-[170px]"
            />
            <div>
              <Button
                variant="ghost"
                size="sm"
                loading={actions.write.isPending}
                onClick={() => actions.write.mutate()}
              >
                Write it for me
              </Button>
            </div>
          </Field>
          <p className="text-muted text-sm">
            This sends from {reply.fromAddress ?? 'your email account'}, as a reply in the same email thread.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button loading={actions.sending} onClick={actions.send}>
              Send reply
            </Button>
            <Button variant="ghost" onClick={() => onReply(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => onReply(true)}>Reply</Button>
          <Button variant="ghost" loading={actions.dealt.isPending} onClick={() => actions.dealt.mutate()}>
            I’ve dealt with this
          </Button>
        </div>
      )}
    </Panel>
  );
}
