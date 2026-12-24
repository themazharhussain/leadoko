'use client';

import { ArrowRightIcon } from '@leadoko/ui/components/icons';
import Meter from '@leadoko/ui/components/ui/Meter';
import Notice from '@leadoko/ui/components/ui/Notice';
import Panel from '@leadoko/ui/components/ui/Panel';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { getSendingPlan } from '../../data/planApi';
import { workspaceKeys } from '../../data/queryKeys';
import { PER_ACCOUNT_PER_DAY, planFor } from './planMath';

// The plan's progress at the top of Email accounts (customer-email-accounts design): how many of the accounts the
// plan calls for are linked, or "Start here" pointing at the plan before one exists.

type PlanProgressProps = { linked: number | undefined; ready: number | undefined };

export default function PlanProgress({ linked, ready }: PlanProgressProps) {
  const { data } = useQuery({ queryKey: workspaceKeys.sendingPlan(), queryFn: getSendingPlan });
  if (!data || linked === undefined) return null;

  if (!data.perDay) {
    return (
      <Notice tone="quiet">
        <b>Start here.</b> Tell us how many emails a day you want to send and we’ll tell you what to buy.{' '}
        <Link className="inline-flex items-center gap-1 font-bold underline" href={ROUTES.emailAccountsPlan}>
          Get your plan
          <ArrowRightIcon className="size-3.5" />
        </Link>
      </Notice>
    );
  }

  const plan = planFor(data.perDay);
  const missing = Math.max(0, plan.accounts - linked);
  return (
    <Panel className="grid gap-3 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-bold font-heading text-lg">
            {linked} of {plan.accounts} email accounts linked
          </h2>
          <p className="text-muted text-sm">
            Your plan: {formatNumber(data.perDay)} emails a day on {plan.domains}{' '}
            {plan.domains === 1 ? 'domain' : 'domains'}.{ready !== undefined ? ` ${ready} ready to send.` : ''}
          </p>
        </div>
        <Link className="inline-flex items-center gap-1 font-bold text-sm underline" href={ROUTES.emailAccountsPlan}>
          Change your plan
          <ArrowRightIcon className="size-3.5" />
        </Link>
      </div>
      <Meter
        value={plan.accounts ? linked / plan.accounts : 0}
        label={`${linked} of ${plan.accounts} linked`}
        good={linked >= plan.accounts}
      />
      {missing > 0 ? (
        <p className="text-muted text-sm">
          Link {missing} more to send {formatNumber(data.perDay)} a day. Until then we send at a safe{' '}
          {PER_ACCOUNT_PER_DAY} a day from each ready account.
        </p>
      ) : null}
    </Panel>
  );
}
