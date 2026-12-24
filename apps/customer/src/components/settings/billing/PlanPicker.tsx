'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Modal from '@leadoko/ui/components/ui/Modal';
import Skeleton from '@leadoko/ui/components/ui/Skeleton';
import { PLUS_TAX } from '@leadoko/ui/constants/pricing';
import { CONTACT_EMAIL } from '@leadoko/ui/constants/site';
import { formatMoney, formatNumber, formatPerUnit } from '@leadoko/ui/utils/format';
import { useEffect } from 'react';
import type { Plan } from '@/api/billingApi';
import { usePlans } from '@/api/queries';
import ChoiceRow from '@/components/settings/ChoiceRow';

type PlanPickerProps = {
  // The plan they are on, ticked when the window opens.
  current?: string;
  picked: string | null;
  onPick: (lookupKey: string) => void;
  saveLabel: string;
  busy?: boolean;
  onSave: () => void;
  onClose: () => void;
  // What happens to the price when changing a plan already paid for.
  changeNote?: string;
};

const MINOR_UNIT: Record<string, string> = { gbp: 'p', usd: '¢', eur: 'c' };

/** "Choose your subscription": the plans on sale, read from Stripe, as one radio list, as the design shows. */
export default function PlanPicker(props: PlanPickerProps) {
  const { data: plans } = usePlans();
  const biggest = plans?.length ? Math.max(...plans.map((plan) => plan.emailsPerMonth)) : null;
  const smallest = plans?.reduce<Plan | undefined>(
    (least, plan) => (!least || plan.emailsPerMonth < least.emailsPerMonth ? plan : least),
    undefined
  );
  const { picked, onPick } = props;

  // Nothing on a plan yet (the trial): start with the smallest plan ticked, so one press continues.
  useEffect(() => {
    if (!picked && smallest) onPick(smallest.lookupKey);
  }, [picked, smallest, onPick]);
  return (
    <Modal
      title="Choose your subscription"
      onClose={props.onClose}
      locked={props.busy}
      footer={
        <Button loading={props.busy} disabled={!props.picked || props.picked === props.current} onClick={props.onSave}>
          {props.saveLabel}
        </Button>
      }
    >
      <div className="grid gap-2.5" role="radiogroup" aria-label="Plans">
        {plans
          ? plans.map((plan) => (
              <PlanRow
                key={plan.lookupKey}
                plan={plan}
                checked={plan.lookupKey === props.picked}
                onPick={props.onPick}
              />
            ))
          : [1, 2, 3].map((row) => <Skeleton key={row} className="h-14 w-full" />)}
      </div>
      <p className="text-muted text-sm">
        Prices are per month{PLUS_TAX}. Every subscription includes unlimited email accounts.
        {biggest && CONTACT_EMAIL ? (
          <>
            {' '}
            Need more than {formatNumber(biggest)}? <a href={`mailto:${CONTACT_EMAIL}`}>Talk to us</a>.
          </>
        ) : null}
      </p>
      {props.changeNote ? <p className="text-muted text-sm">{props.changeNote}</p> : null}
    </Modal>
  );
}

function PlanRow({ plan, checked, onPick }: { plan: Plan; checked: boolean; onPick: (lookupKey: string) => void }) {
  const unit = MINOR_UNIT[plan.currency.toLowerCase()];
  return (
    <ChoiceRow name="plan" value={plan.lookupKey} checked={checked} onChange={() => onPick(plan.lookupKey)}>
      <span className="grid py-2">
        <b>{formatNumber(plan.emailsPerMonth)} emails a month</b>
        {unit ? (
          <span className="text-muted text-sm">
            {formatPerUnit(plan.amountMinor / 100, plan.emailsPerMonth, unit)} an email
          </span>
        ) : null}
      </span>
      <b className="ml-auto tabular-nums">{formatMoney(plan.amountMinor, plan.currency.toUpperCase())}</b>
    </ChoiceRow>
  );
}
