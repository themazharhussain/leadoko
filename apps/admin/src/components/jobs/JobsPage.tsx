'use client';

import Button from '@leadoko/ui/components/ui/Button';
import ListSkeleton from '@leadoko/ui/components/ui/ListSkeleton';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import Table, { type Column } from '@leadoko/ui/components/ui/Table';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatDateTime, formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { getJobs, retryFailed } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import AdminPageHead from '@/components/layout/AdminPageHead';
import Mono from '@/components/Mono';
import type { FailureGroup, Jobs, QueueStats } from '@/types/types';

function RetryButton({ queue }: { queue: string }) {
  const retry = useAction({
    run: () => retryFailed(queue),
    invalidates: [adminKeys.jobs()],
    success: (result) => `${formatNumber(result.retried)} failed jobs in ${queue} queued again.`,
    failure: 'Couldn’t retry those jobs.',
  });
  return (
    <Button variant="ghost" size="sm" loading={retry.isPending} onClick={() => retry.mutate()}>
      Retry failed
    </Button>
  );
}

const QUEUE_COLUMNS: Column<QueueStats>[] = [
  { key: 'name', header: 'Queue', cell: (q) => <Mono>{q.name}</Mono> },
  { key: 'waiting', header: 'Waiting', align: 'right', cell: (q) => formatNumber(q.waiting) },
  { key: 'active', header: 'Active', align: 'right', cell: (q) => formatNumber(q.active) },
  { key: 'delayed', header: 'Delayed', align: 'right', wideOnly: true, cell: (q) => formatNumber(q.delayed) },
  { key: 'completed', header: 'Done', align: 'right', cell: (q) => formatNumber(q.completed) },
  {
    key: 'failed',
    header: 'Failed',
    align: 'right',
    cell: (q) => (q.failed ? <b className="text-warn-ink">{formatNumber(q.failed)}</b> : '0'),
  },
  { key: 'retry', header: '', align: 'right', cell: (q) => (q.failed ? <RetryButton queue={q.name} /> : null) },
];

const FAILURE_COLUMNS: Column<FailureGroup>[] = [
  { key: 'reason', header: 'Reason', cell: (f) => <span className="block truncate">{f.reason}</span> },
  { key: 'queue', header: 'Queue', cell: (f) => <Mono>{f.queue}</Mono> },
  { key: 'count', header: 'Count', align: 'right', cell: (f) => formatNumber(f.count) },
  { key: 'first', header: 'First seen', wideOnly: true, cell: (f) => formatDateTime(f.firstSeen) },
  { key: 'last', header: 'Last seen', wideOnly: true, cell: (f) => formatDateTime(f.lastSeen) },
  { key: 'sample', header: 'Example job', wideOnly: true, cell: (f) => <Mono>{f.sample}</Mono> },
];

const isBusy = (queue: QueueStats) => queue.waiting || queue.active || queue.delayed || queue.failed;

/** What the engine is working through, and what broke, grouped by reason. */
export default function JobsPage() {
  const query = useQuery({ queryKey: adminKeys.jobs(), queryFn: getJobs });
  return (
    <>
      <AdminPageHead group="system">
        What the engine is working through, and every failure, grouped by reason. Done jobs are kept a day, failed ones
        a week.
      </AdminPageHead>
      <QueryState query={query} loading={<ListSkeleton />} failure="We couldn’t load the jobs">
        {(jobs) => <JobsBody jobs={jobs} />}
      </QueryState>
    </>
  );
}

function JobsBody({ jobs }: { jobs: Jobs }) {
  const busy = jobs.queues.filter(isBusy);
  const idle = jobs.queues.length - busy.length;

  return (
    <>
      <Panel className="overflow-hidden">
        <Table caption="Queues" density="dense" columns={QUEUE_COLUMNS} rows={busy} rowId={(q) => q.name} />
        <p className="border-line border-t px-5 py-4 text-[15px] text-muted">
          Only queues with work waiting or failures are shown. The other {formatNumber(idle)} are idle.
        </p>
      </Panel>
      <Panel className="overflow-hidden">
        <Table
          caption="Failures"
          density="dense"
          columns={FAILURE_COLUMNS}
          rows={jobs.failures}
          rowId={(f) => `${f.queue}:${f.reason}`}
        />
        {jobs.failures.length === 0 ? <p className="px-5 py-4 text-[15px] text-muted">Nothing has failed.</p> : null}
      </Panel>
    </>
  );
}
