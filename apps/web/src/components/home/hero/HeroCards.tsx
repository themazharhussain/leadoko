'use client';

import { TickIcon } from '@leadoko/ui/components/icons';
import Avatar from '@leadoko/ui/components/ui/Avatar';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { SAFE_DAILY_PER_MAILBOX } from '@leadoko/ui/constants/pricing';
import { cn } from '@leadoko/ui/utils/cn';
import { formatNumber } from '@leadoko/ui/utils/format';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useLaunch } from '@/components/home/launch/LaunchProvider';
import { EXAMPLE_REPLIES } from '@/constants/content';
import { useTicker } from './useTicker';

const CARD = 'rounded-2xl border border-line bg-panel p-3.5 shadow-lift';

/** "Sent today": a counter that ticks up with a bar filling behind it. */
export function SentTodayCard({ className }: { className?: string }) {
  const sent = useTicker({ start: 11, max: SAFE_DAILY_PER_MAILBOX, every: 2200, still: 18 });
  const reduced = useReducedMotion();

  return (
    <div className={cn(CARD, 'w-[210px]', className)}>
      <div className="flex items-baseline justify-between text-muted text-xs">
        <span>Sent today</span>
        <span>limit {SAFE_DAILY_PER_MAILBOX}</span>
      </div>
      <div className="mt-1 font-mono font-semibold text-2xl tabular-nums">
        {formatNumber(sent)} <span className="font-normal text-muted text-sm">of {SAFE_DAILY_PER_MAILBOX}</span>
      </div>
      <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
        <motion.div
          className="h-full origin-left rounded-full bg-brand"
          initial={false}
          animate={{ scaleX: sent / SAFE_DAILY_PER_MAILBOX }}
          transition={reduced ? { duration: 0 } : { duration: 0.8, ease: 'easeOut' }}
        />
      </div>
    </div>
  );
}

/** One lead with a verified email, the way the app lists it. */
export function VerifiedLeadCard({ className }: { className?: string }) {
  return (
    <div className={cn(CARD, 'flex w-[270px] items-center gap-3', className)}>
      <Avatar name="Priya Shah" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold text-sm">Priya Shah</div>
        <div className="truncate text-muted text-xs">Owner</div>
        <div className="truncate font-mono text-[11px] text-muted">priya@leafandbean.com</div>
      </div>
      <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-1 font-semibold text-ok-ink text-[11px]">
        <TickIcon className="size-3 stroke-[2.6]" />
        Verified
      </span>
    </div>
  );
}

/** Interested replies: a new one slides in at the top every few seconds, the oldest drops off. */
export function InboxLoopCard({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const { preview } = useLaunch();
  const [ids, setIds] = useState([2, 1, 0]);
  const extra = preview.reply;

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => setIds((current) => [current[0] + 1, ...current].slice(0, 3)), 3600);

    return () => window.clearInterval(timer);
  }, [reduced]);

  return (
    <div className={cn(CARD, 'w-full min-[1000px]:w-[330px]', className)}>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold text-sm">Interested replies</span>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 font-mono font-semibold text-brand-strong text-xs tabular-nums">
          {ids[0] + 1 + (extra ? 1 : 0)} new
        </span>
      </div>
      <ul className="grid gap-1.5 overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          {extra ? (
            <ReplyRow
              key={`preview-${extra.name}-${extra.message}`}
              name={extra.name}
              detail={extra.role}
              text={extra.message}
              reduced={Boolean(reduced)}
            />
          ) : null}
          {ids.slice(0, extra ? 2 : 3).map((id) => {
            const reply = EXAMPLE_REPLIES[id % EXAMPLE_REPLIES.length];
            return (
              <ReplyRow key={id} name={reply.name} detail={reply.org} text={reply.text} reduced={Boolean(reduced)} />
            );
          })}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function ReplyRow({ name, detail, text, reduced }: { name: string; detail: string; text: string; reduced: boolean }) {
  return (
    <motion.li
      layout={!reduced}
      initial={reduced ? false : { opacity: 0, y: -18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.5, ease: [0.21, 0.8, 0.3, 1] }}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 rounded-xl bg-canvas px-2.5 py-2"
    >
      <Avatar name={name} tone="hot" />
      <div className="min-w-0">
        <div className="truncate font-semibold text-[13px]">
          {name} <span className="font-normal text-muted">· {detail}</span>
        </div>
        <div className="truncate text-muted text-xs">{text}</div>
      </div>
      <StatusTag tone="hot">Interested</StatusTag>
    </motion.li>
  );
}
