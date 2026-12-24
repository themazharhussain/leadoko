'use client';

import Avatar from '@leadoko/ui/components/ui/Avatar';
import SegmentedControl from '@leadoko/ui/components/ui/SegmentedControl';
import { useState } from 'react';
import { DEMO_REPLIES } from './demoData';

type Filter = 'talk' | 'done' | 'all';

/** Replies that want to talk first, the rest one click away. */
export default function DemoInbox() {
  const [filter, setFilter] = useState<Filter>('talk');
  const open = DEMO_REPLIES.filter((reply) => !reply.dealtWith);
  const shown =
    filter === 'talk' ? open : filter === 'done' ? DEMO_REPLIES.filter((reply) => reply.dealtWith) : DEMO_REPLIES;

  return (
    <>
      <SegmentedControl
        variant="pills"
        label="Show"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'talk', label: 'Want to talk', count: open.length },
          { value: 'done', label: 'Dealt with' },
          { value: 'all', label: 'All replies' },
        ]}
      />
      <ul className="overflow-hidden rounded-xl border border-line bg-panel">
        {shown.map((reply) => (
          <li key={reply.name} className="flex gap-3.5 border-line border-b px-4 py-3.5 last:border-b-0">
            <Avatar name={reply.name} tone={reply.dealtWith ? 'neutral' : 'hot'} />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[15px]">
                <b>
                  {reply.name} <span className="font-normal text-muted">· {reply.org}</span>
                </b>
                <time className="font-mono text-muted text-xs">{reply.time}</time>
              </p>
              <p className="text-[15px]">{reply.text}</p>
              <p className="text-muted text-[13px]">{reply.campaign}</p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
