'use client';

import { useMe } from '@leadoko/ui/auth/hooks/useMe';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Panel, { PanelHeader } from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatStrip, { type Stat } from '@leadoko/ui/components/ui/StatStrip';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { firstName, formatDateTime, formatGreeting, formatNumber, formatRate } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { getAlerts, getOverview, getSeedLoad } from '../data/adminApi';
import { getJobs } from '../data/opsApi';
import { adminKeys } from '../data/queryKeys';
import type { Overview } from '../data/types';
import { buyMoreWarning, RECEIVING_PROVIDER } from '../shared/words';

type Alert = { title: string; text: string; href: string };

const BOUNCE_PAUSE_PERCENT = 3;

/** The four headline numbers. Until the API sends sending numbers, the counts it does send stand in. */
function stats(o: Overview): Stat[] {
  const customers: Stat = {
    label: 'Customers',
    value: formatNumber(o.workspaces),
    note:
      o.trials === undefined
        ? `${formatNumber(o.signupsLast7Days)} new in 7 days`
        : `${formatNumber(o.trials)} on trial`,
  };
  if (o.sentToday === undefined) {
    return [
      customers,
      { label: 'Email accounts', value: formatNumber(o.mailboxes.total) },
      { label: 'Website addresses', value: formatNumber(o.domains.total) },
      { label: 'Sign-ups, last 7 days', value: formatNumber(o.signupsLast7Days) },
    ];
  }
  return [
    customers,
    {
      label: 'Emails sent today',
      value: formatNumber(o.sentToday),
      note: o.campaignsFlying === undefined ? undefined : `${formatNumber(o.campaignsFlying)} campaigns flying`,
    },
    ...(o.interestedThisMonth === undefined
      ? []
      : [
          {
            label: 'Interested this month',
            value: formatNumber(o.interestedThisMonth),
            hot: true,
            note: 'across every customer',
          },
        ]),
    ...(o.bounceRate === undefined
      ? []
      : [{ label: 'Bounce rate', value: formatRate(o.bounceRate), note: `we pause at ${BOUNCE_PAUSE_PERCENT}%` }]),
  ];
}

/** Today: what needs a person, then the headline numbers across every customer. */
export default function OverviewPage() {
  const { data: me } = useMe();
  const overviewQuery = useQuery({ queryKey: adminKeys.overview(), queryFn: getOverview });
  const overview = overviewQuery.data;
  const { data: jobs } = useQuery({ queryKey: adminKeys.jobs(), queryFn: getJobs });
  const { data: health } = useQuery({ queryKey: adminKeys.alerts(), queryFn: getAlerts });
  const { data: seedLoad } = useQuery({ queryKey: adminKeys.seedLoad(), queryFn: getSeedLoad });

  const alerts: Alert[] = [];
  const overloaded = seedLoad?.providers.filter((row) => row.buyMore) ?? [];
  if (seedLoad && overloaded.length) {
    alerts.push({
      title: buyMoreWarning(seedLoad.buyMoreAbove),
      text: `Over the limit: ${overloaded.map((row) => RECEIVING_PROVIDER[row.provider]).join(', ')}.`,
      href: ROUTES.adminSeeds,
    });
  }
  const held = (health?.counts.mailbox_paused ?? 0) + (health?.counts.mailbox_slowed ?? 0);
  if (held) {
    alerts.push({
      title: `${formatNumber(held)} inboxes are paused or slowed by the brakes`,
      text: 'Each alert says why in the words the customer was given.',
      href: ROUTES.adminAlerts,
    });
  }
  const failed = jobs?.queues.reduce((sum, queue) => sum + queue.failed, 0) ?? 0;
  const worst = jobs?.failures[0];
  if (failed && worst) {
    alerts.push({
      title: `${formatNumber(failed)} jobs have failed`,
      text: `Most often: ${worst.reason}, last at ${formatDateTime(worst.lastSeen)}.`,
      href: ROUTES.adminJobs,
    });
  }
  if (overview?.mailboxes.needsAttention) {
    alerts.push({
      title: `${formatNumber(overview.mailboxes.needsAttention)} email accounts need signing in again`,
      text: 'Most are sign-ins that expired or passwords that changed.',
      href: ROUTES.adminMailboxesNeedingHelp,
    });
  }
  if (overview?.domains.failing) {
    alerts.push({
      title: `${formatNumber(overview.domains.failing)} website addresses are failing their checks`,
      text: 'Sending stops for an address after 3 days failing.',
      href: ROUTES.adminDomainsFailing,
    });
  }

  return (
    <>
      <PageTitle title={`${formatGreeting()}${me ? `, ${firstName(me.user.name)}` : ''}.`}>
        {alerts.length ? (
          <>
            <b className="text-warn">{formatNumber(alerts.length)} things need a look.</b> Everything else is running by
            itself.
          </>
        ) : (
          'Nothing needs you right now.'
        )}
      </PageTitle>
      <QueryState query={overviewQuery} skeleton="h-24 rounded-xl" failure="We couldn’t load the numbers">
        {(loaded) => <StatStrip stats={stats(loaded)} />}
      </QueryState>
      {alerts.length ? (
        <Panel>
          <PanelHeader title="Needs a look" />
          {alerts.map((alert) => (
            <Link
              key={alert.title}
              href={alert.href}
              className="grid gap-1 border-line border-t px-5 py-3.5 text-ink no-underline first-of-type:border-t-0 hover:bg-hover"
            >
              <b>{alert.title}</b>
              <span className="text-[15px] text-muted">{alert.text}</span>
            </Link>
          ))}
        </Panel>
      ) : null}
    </>
  );
}
