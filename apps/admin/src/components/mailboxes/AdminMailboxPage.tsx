'use client';

import FactList from '@leadoko/ui/components/ui/FactList';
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
import { getMailbox } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import LineChart from '@/components/LineChart';
import Mono from '@/components/Mono';
import type { AdminMailboxDetail, MailboxSeriesPoint } from '@/types/types';
import { AUTH, HEALTH_BAND, MAILBOX_KIND, MAILBOX_STATE, PROVIDER, tagProps } from '@/utils/words';
import AdminMailboxControls from './AdminMailboxControls';

const percent = (rate: number) => `${Math.round(rate * 100)}%`;
const dayLabel = (day: string) => formatShortDate(`${day}T12:00:00Z`);

const DAY_COLUMNS: Column<MailboxSeriesPoint>[] = [
  { key: 'day', header: 'Day', cell: (p) => dayLabel(p.day) },
  { key: 'campaign', header: 'Campaign sent', align: 'right', cell: (p) => formatNumber(p.campaignSent) },
];

function stats(m: AdminMailboxDetail): Stat[] {
  return [
    { label: 'Campaign a day', value: formatNumber(m.dailyLimit), note: `${formatNumber(m.sentToday)} sent today` },
    { label: 'Sent, last 30 days', value: formatNumber(m.series.reduce((sum, p) => sum + p.campaignSent, 0)) },
  ];
}

function verdictFacts(m: AdminMailboxDetail) {
  const v = m.verdict;
  if (!v) return [];
  return [
    { term: 'Brakes', detail: <StatusTag {...tagProps(HEALTH_BAND[v.band])} /> },
    ...(m.healthReason ? [{ term: 'Why', detail: m.healthReason }] : []),
    { term: 'Cold sending at', detail: percent(v.coldFactor) },
    ...(v.bounceRate30d === undefined ? [] : [{ term: 'Bounces, 30 days', detail: percent(v.bounceRate30d) }]),
    ...(v.heldUntil ? [{ term: 'Held until', detail: formatDateTime(v.heldUntil) }] : []),
    ...(v.checkedAt ? [{ term: 'Last checked', detail: formatDateTime(v.checkedAt) }] : []),
  ];
}

/** One customer inbox: what the brakes say and what it sent in the last 30 days. */
export default function AdminMailboxPage({ mailboxId }: { mailboxId: string }) {
  const router = useRouter();
  const query = useQuery({ queryKey: adminKeys.mailbox(mailboxId), queryFn: () => getMailbox(mailboxId) });

  return (
    <QueryState query={query} failure="We couldn’t load this inbox">
      {(m) => {
        const points = m.series.map((p) => ({ label: dayLabel(p.day), value: p.campaignSent }));
        const max = Math.max(1, ...m.series.map((p) => p.campaignSent));
        return (
          <>
            <PageTitle title={m.address}>
              <StatusTag {...tagProps(MAILBOX_STATE[m.displayStatus])} /> {MAILBOX_KIND[m.kind]} of{' '}
              <Link href={ROUTES.adminMailboxesFor(m.workspaceId)}>{m.workspaceName}</Link>.{' '}
              <Link href={ROUTES.adminMailboxes}>All inboxes</Link>
            </PageTitle>
            <StatStrip stats={stats(m)} />
            <Panel>
              <PanelHeader title="Sent, last 30 days" aside={`${formatNumber(m.sentToday)} sent today`} />
              <div className="grid gap-2 px-[18px] py-4">
                <LineChart
                  points={points}
                  max={max}
                  label="Campaign emails sent each day over the last 30 days"
                  format={formatNumber}
                />
                <div className="flex justify-between text-[13px] text-muted">
                  <span>{points[0]?.label}</span>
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
