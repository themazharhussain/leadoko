'use client';

import FactList from '@leadoko/ui/components/ui/FactList';
import { HEALTH_GOOD } from '@leadoko/ui/components/ui/HealthRing';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Panel, { PanelHeader } from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatStrip, { type Stat } from '@leadoko/ui/components/ui/StatStrip';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Table, { type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatDateTime, formatNumber, formatShortDate } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getMailbox } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';
import type { AdminMailboxDetail, MailboxSeriesPoint } from '../data/types';
import LineChart from '../shared/LineChart';
import Mono from '../shared/Mono';
import { AUTH, HEALTH_BAND, MAILBOX_KIND, MAILBOX_STATE, PROVIDER, tagProps } from '../shared/words';
import AdminMailboxControls from './AdminMailboxControls';

const percent = (rate: number) => `${Math.round(rate * 100)}%`;
const dayLabel = (day: string) => formatShortDate(`${day}T12:00:00Z`);

const DAY_COLUMNS: Column<MailboxSeriesPoint>[] = [
  { key: 'day', header: 'Day', cell: (p) => dayLabel(p.day) },
  { key: 'warmup', header: 'Warm-up sent', align: 'right', cell: (p) => formatNumber(p.warmupSent) },
  { key: 'campaign', header: 'Campaign sent', align: 'right', cell: (p) => formatNumber(p.campaignSent) },
  {
    key: 'rate',
    header: 'In inbox',
    align: 'right',
    cell: (p) =>
      p.inboxRate === null ? (
        <span className="text-muted">–</span>
      ) : p.inboxRate < HEALTH_GOOD / 100 ? (
        <b className="text-warn">{percent(p.inboxRate)}</b>
      ) : (
        percent(p.inboxRate)
      ),
  },
];

function stats(m: AdminMailboxDetail): Stat[] {
  return [
    {
      label: 'Warm-up day',
      value: m.warmup.day ? formatNumber(m.warmup.day) : '–',
      note: m.warmup.startedAt ? `started ${formatShortDate(m.warmup.startedAt)}` : 'not started',
    },
    { label: 'Warm-up a day', value: formatNumber(m.warmup.target), note: `${m.warmup.mode} mode` },
    ...(m.kind === 'client'
      ? [
          {
            label: 'Campaign a day',
            value: formatNumber(m.dailyLimit),
            note: `${formatNumber(m.sentToday)} sent today`,
          },
        ]
      : []),
    {
      label: 'In inbox, 7 days',
      value: m.score === null || m.score === undefined ? '–' : `${m.score}%`,
      note: `ready at ${HEALTH_GOOD}%`,
    },
  ];
}

function verdictFacts(m: AdminMailboxDetail) {
  const v = m.verdict;
  if (!v) return [];
  return [
    { term: 'Brakes', detail: <StatusTag {...tagProps(HEALTH_BAND[v.band])} /> },
    ...(m.warmup.healthReason ? [{ term: 'Why', detail: m.warmup.healthReason }] : []),
    { term: 'Cold sending at', detail: percent(v.coldFactor) },
    ...(v.spamRate7d === undefined ? [] : [{ term: 'Spam, 7 days', detail: percent(v.spamRate7d) }]),
    ...(v.bounceRate30d === undefined ? [] : [{ term: 'Bounces, 30 days', detail: percent(v.bounceRate30d) }]),
    ...(v.heldUntil ? [{ term: 'Held until', detail: formatDateTime(v.heldUntil) }] : []),
    ...(v.checkedAt ? [{ term: 'Last checked', detail: formatDateTime(v.checkedAt) }] : []),
  ];
}

/** One inbox, seed or customer's: where it is in warm-up, what the brakes say, and its last 30 days. */
export default function AdminMailboxPage({ mailboxId }: { mailboxId: string }) {
  const router = useRouter();
  const query = useQuery({ queryKey: adminKeys.mailbox(mailboxId), queryFn: () => getMailbox(mailboxId) });

  return (
    <QueryState query={query} failure="We couldn’t load this inbox">
      {(m) => {
        const points = m.series.map((p) => ({ label: dayLabel(p.day), value: p.inboxRate }));
        const placed = m.series.filter((p) => p.inboxRate !== null);
        return (
          <>
            <PageTitle title={m.address}>
              <StatusTag {...tagProps(MAILBOX_STATE[m.displayStatus])} /> {MAILBOX_KIND[m.kind]}
              {m.kind === 'client' ? (
                <>
                  {' '}
                  of <Link href={ROUTES.adminMailboxesFor(m.workspaceId)}>{m.workspaceName}</Link>
                </>
              ) : null}
              . <Link href={ROUTES.adminMailboxes}>All inboxes</Link>
            </PageTitle>
            <StatStrip stats={stats(m)} />
            <Panel>
              <PanelHeader
                title="In inbox, last 30 days"
                aside={placed.length ? `${placed.length} days with warm-up mail placed` : 'nothing placed yet'}
              />
              <div className="grid gap-2 px-[18px] py-4">
                <LineChart
                  points={points}
                  max={1}
                  threshold={HEALTH_GOOD / 100}
                  label="Share of warm-up mail reaching the inbox each day over the last 30 days"
                  format={percent}
                />
                <div className="flex justify-between text-[13px] text-muted">
                  <span>{points[0]?.label}</span>
                  <span>dashed line: ready at {HEALTH_GOOD}%</span>
                  <span>{points.at(-1)?.label}</span>
                </div>
              </div>
            </Panel>
            <div className="grid gap-5 min-[900px]:grid-cols-[minmax(0,1fr)_320px]">
              <Panel className="overflow-hidden">
                <PanelHeader title="Day by day" aside="oldest first" />
                <Table
                  caption="The last 30 days"
                  density="dense"
                  columns={DAY_COLUMNS}
                  rows={m.series}
                  rowId={(p) => p.day}
                />
              </Panel>
              <Panel className="grid content-start gap-4 px-[18px] py-4">
                <FactList
                  variant="plain"
                  facts={[
                    ...verdictFacts(m),
                    { term: 'Provider', detail: `${PROVIDER[m.provider]} · ${AUTH[m.auth]}` },
                    { term: 'Name people see', detail: m.displayName ?? 'Not set' },
                    ...(m.warmup.readyAt ? [{ term: 'Ready since', detail: formatShortDate(m.warmup.readyAt) }] : []),
                    { term: 'Mailbox id', detail: <Mono>{m.id}</Mono> },
                  ]}
                />
                <AdminMailboxControls mailbox={m} onRemoved={() => router.push(ROUTES.adminMailboxes)} />
              </Panel>
            </div>
          </>
        );
      }}
    </QueryState>
  );
}
