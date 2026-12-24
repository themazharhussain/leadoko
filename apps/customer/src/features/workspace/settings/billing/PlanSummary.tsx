import FactList from '@leadoko/ui/components/ui/FactList';
import Meter from '@leadoko/ui/components/ui/Meter';
import { PLUS_VAT, VAT_REGISTERED } from '@leadoko/ui/constants/pricing';
import { formatLongDate, formatMoney, formatNumber } from '@leadoko/ui/utils/format';
import type { ReactNode } from 'react';
import type { Billing } from '../../data/billingApi';

/** What the plan is and how much of it is used: the trial, or the paid plan with its price and next payment. */
export default function PlanSummary({ billing }: { billing: Billing }) {
  const { plan, usage, state } = billing;
  const used = `${formatNumber(usage.used)} of ${formatNumber(usage.allowance)}`;
  const onTrial = state === 'trial' || state === 'trial_ended';
  return (
    <>
      <div>
        <h2 className="font-bold font-heading text-[19px]">
          {onTrial || !plan ? 'Free trial' : `${formatNumber(plan.emailsPerMonth)} emails a month`}
        </h2>
        <p className="mt-1.5 text-[17px]">{priceLine(billing)}</p>
        {billing.nextPlan && plan ? (
          <p className="mt-1.5 text-muted text-sm">
            Then {formatNumber(billing.nextPlan.emailsPerMonth)} emails a month,{' '}
            {formatMoney(billing.nextPlan.amountMinor, plan.currency.toUpperCase())}
            {PLUS_VAT}, from {dateOf(billing.nextPlan.startsAt)}.
          </p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <p className="flex justify-between gap-3">
          <span>{onTrial ? 'Free emails used' : 'Emails sent this month'}</span>
          <b className="tabular-nums">{used}</b>
        </p>
        <Meter value={usage.allowance ? usage.used / usage.allowance : 0} label={`${used} used`} className="h-2" />
      </div>
      <FactList
        facts={[
          { term: 'What counts', detail: 'Every email, first emails and follow-ups' },
          { term: 'Email accounts', detail: 'Free, as many as you like' },
        ]}
      />
      <p className="text-muted text-sm">
        {onTrial
          ? 'When the free emails or the 14 days run out, sending stops until you choose a subscription.'
          : `When this month’s emails are used up, sending stops until ${dateOf(billing.renewsAt) ?? 'your next payment'}.`}
      </p>
    </>
  );
}

function priceLine(billing: Billing): ReactNode {
  const { plan, state } = billing;
  if (state === 'trial') {
    return (
      <>
        <b>{formatNumber(billing.trial.emails)} free emails</b>{' '}
        <span className="text-muted text-sm">until {dateOf(billing.trial.endsAt)}, or until they run out</span>
      </>
    );
  }
  if (state === 'trial_ended' || !plan) return <b>Your free trial has ended</b>;
  const price = `${formatMoney(plan.amountMinor, plan.currency.toUpperCase())} a month`;
  const when = billing.cancelAtPeriodEnd
    ? `ends on ${dateOf(billing.renewsAt)}`
    : billing.nextPlan
      ? `until ${dateOf(billing.renewsAt)}`
      : `renews on ${dateOf(billing.renewsAt)}`;
  return (
    <>
      <b>{price}</b> <span className="text-muted text-sm">{VAT_REGISTERED ? `plus VAT, ${when}` : when}</span>
    </>
  );
}

function dateOf(iso: string | null): string | null {
  return iso ? formatLongDate(new Date(iso)) : null;
}
