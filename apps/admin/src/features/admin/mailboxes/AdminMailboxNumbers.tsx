'use client';

import FactList from '@leadoko/ui/components/ui/FactList';
import SegmentedControl from '@leadoko/ui/components/ui/SegmentedControl';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getMailboxStats } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';

const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
] as const;
type Period = (typeof PERIODS)[number]['value'];

/** One customer inbox's real numbers over the period chosen: the same figures the customer sees in their own panel. */
export default function AdminMailboxNumbers({ mailboxId }: { mailboxId: string }) {
  const [period, setPeriod] = useState<Period>('30');
  const days = Number(period);
  const { data } = useQuery({
    queryKey: [...adminKeys.mailboxStats(mailboxId), days],
    queryFn: () => getMailboxStats(mailboxId, days),
    placeholderData: (previous) => previous,
  });
  const row = data?.items[0];
  const count = (value: number | undefined) => (row ? formatNumber(value ?? 0) : '–');

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-[15px]">Its numbers</h3>
        <SegmentedControl variant="pills" label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <FactList
        facts={[
          { term: 'Emails to people', detail: count(row?.cold.sent) },
          { term: 'Reminders', detail: count(row?.cold.followUps) },
          { term: 'Replies', detail: count(row?.cold.replies) },
          { term: 'Bounced', detail: count(row?.cold.bounces) },
          { term: 'Opted out', detail: count(row?.cold.optOuts) },
          { term: 'Warm-up sent', detail: count(row?.warmup.sent) },
          { term: 'Warm-up received', detail: count(row?.warmup.received) },
        ]}
      />
    </section>
  );
}
