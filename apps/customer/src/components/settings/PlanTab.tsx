'use client';

import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Modal from '@leadoko/ui/components/ui/Modal';
import Notice from '@leadoko/ui/components/ui/Notice';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatLongDate, formatNumber } from '@leadoko/ui/utils/format';
import { showToast } from '@leadoko/ui/utils/toast';
import { useCallback, useEffect, useState } from 'react';
import { type Billing, cancelPlan, changePlan, payNow, resumePlan, startCheckout } from '@/api/billingApi';
import { useBilling, usePlans } from '@/api/queries';
import { useWorkspaceSession } from '@/hooks/useWorkspaceSession';
import CardSection from './billing/CardSection';
import PlanPicker from './billing/PlanPicker';
import PlanSummary from './billing/PlanSummary';
import SecureCardForm from './billing/SecureCardForm';
import { finishCardCheck, stripeFor } from './billing/stripe';
import { useWaitForBilling } from './billing/useWaitForBilling';
import SettingsSection from './SettingsSection';
import SettingsSkeleton from './SettingsSkeleton';

// Settings > Your plan (docs/billing.md): the trial or plan, choosing or changing it, the card and cancelling. Each
// change asks Stripe; the page then waits for Stripe's webhook to bring it back before it says it is done.

type Step = { kind: 'none' } | { kind: 'pick' } | { kind: 'pay'; lookupKey: string } | { kind: 'cancel' };

export default function PlanTab() {
  const billingQuery = useBilling();
  const billing = billingQuery.data;
  const { role } = useWorkspaceSession();
  const isOwner = role === 'owner';
  // Read with the page, so "Choose your subscription" opens with the plans already there. Only owners can choose one.
  const plans = usePlans({ enabled: isOwner });
  // Stripe.js loads in the background now, so the payment form opens without waiting for it.
  const publishableKey = isOwner ? billing?.publishableKey : null;
  useEffect(() => {
    if (publishableKey) void stripeFor(publishableKey);
  }, [publishableKey]);
  if (billingQuery.error) {
    return (
      <LoadError title="We couldn’t load your plan" error={billingQuery.error} onRetry={() => billingQuery.refetch()} />
    );
  }
  if (isOwner && plans.error) {
    return <LoadError title="We couldn’t load the plans" error={plans.error} onRetry={() => plans.refetch()} />;
  }
  if (!billing || (isOwner && plans.isPending)) {
    return (
      <SettingsSkeleton blocks={['h-6 w-64 max-w-full', 'h-5 w-80 max-w-full', 'h-8 w-full', 'h-[100px] w-full']} />
    );
  }
  return (
    <>
      <StateNotice billing={billing} isOwner={isOwner} />
      <PlanSection billing={billing} isOwner={isOwner} />
      {billing.plan ? <CardSection billing={billing} canChange={isOwner} /> : null}
    </>
  );
}

function PlanSection({ billing, isOwner }: { billing: Billing; isOwner: boolean }) {
  const { me } = useWorkspaceSession();
  const payerName = me?.user.name ?? '';
  const [step, setStep] = useState<Step>({ kind: 'none' });
  const [picked, setPicked] = useState<string | null>(null);
  // A payment going through: the pay window can't be closed until it ends.
  const [payInProgress, setPayInProgress] = useState(false);
  const { waiting, waitFor } = useWaitForBilling();
  const paying = billing.state === 'active' || billing.state === 'payment_due';
  const close = () => setStep({ kind: 'none' });
  // The plan they have chosen: a smaller one waiting for the next billing date, or the one they are on.
  const chosen = billing.nextPlan?.lookupKey ?? billing.plan?.lookupKey;
  const changing = billing.cancelAtPeriodEnd || Boolean(billing.nextPlan);
  const openPicker = () => {
    setPicked(chosen ?? null);
    setStep({ kind: 'pick' });
  };

  const change = useAction({
    // A bigger plan may need the bank's check first; a decline comes back as the error, and the window stays open.
    run: async (lookupKey: string) => {
      const reply = await changePlan(lookupKey);
      await finishCardCheck(billing.publishableKey, reply.cardCheckSecret);
    },
    invalidates: [],
    failure: 'Sorry, we couldn’t change your subscription. Try again.',
    // The window stays open, its button loading, until Stripe's webhook has brought the change back.
    onSuccess: async (_result, lookupKey) => {
      let after: Billing | undefined;
      const done = await waitFor((next) => {
        after = next;
        return (next.nextPlan?.lookupKey ?? next.plan?.lookupKey) === lookupKey;
      });
      close();
      showToast(done ? changedMessage(after) : 'Subscription changed. It will show in a moment.', 'success');
    },
  });
  const cancel = useAction({
    run: () => cancelPlan(),
    invalidates: [],
    failure: 'Sorry, we couldn’t cancel your subscription. Try again.',
    onSuccess: async () => {
      let after: Billing | undefined;
      await waitFor((next) => {
        after = next;
        return next.cancelAtPeriodEnd;
      });
      close();
      const until = after?.renewsAt ? formatLongDate(new Date(after.renewsAt)) : null;
      showToast(
        until
          ? `Subscription cancelled. You can send until ${until}.`
          : 'Subscription cancelled. You can send until the month ends.',
        'success'
      );
    },
  });
  const resume = useAction({
    run: () => resumePlan(),
    invalidates: [],
    failure: 'Sorry, we couldn’t keep your subscription. Try again.',
    onSuccess: async () => {
      await waitFor((next) => !next.cancelAtPeriodEnd && !next.nextPlan);
      showToast('Your subscription carries on.', 'success');
    },
  });
  const startSession = useCallback(() => startCheckout(step.kind === 'pay' ? step.lookupKey : ''), [step]);
  // Pay keeps loading until the plan shows as started; then the window closes.
  const paid = async () => {
    const done = await waitFor((next) => next.state === 'active');
    close();
    showToast(
      done ? 'Thanks! Your subscription has started.' : 'Thanks! Your subscription will show in a moment.',
      'success'
    );
  };

  return (
    <SettingsSection>
      <PlanSummary billing={billing} />
      {isOwner ? (
        <div className="flex flex-wrap gap-2">
          <Button variant={paying ? 'ghost' : 'solid'} onClick={openPicker}>
            {paying ? 'Change my subscription' : 'Choose a subscription'}
          </Button>
          {paying && !billing.cancelAtPeriodEnd ? (
            <Button variant="ghost" onClick={() => setStep({ kind: 'cancel' })}>
              Cancel plan
            </Button>
          ) : null}
          {changing ? (
            <Button variant="ghost" loading={resume.isPending || waiting} onClick={() => resume.mutate()}>
              {/* Says what it undoes: the cancel, or the smaller plan waiting for the next billing date. */}
              {billing.cancelAtPeriodEnd || !billing.plan
                ? 'Don’t cancel'
                : `Stay on ${formatNumber(billing.plan.emailsPerMonth)} emails`}
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-muted text-sm">Only an owner of this workspace can choose or change the subscription.</p>
      )}
      {step.kind === 'cancel' ? (
        <ConfirmPanel
          title="Cancel your subscription?"
          confirmLabel="Yes, cancel it"
          busy={cancel.isPending || waiting}
          onConfirm={() => cancel.mutate()}
          onCancel={close}
        >
          Sending carries on until the end of the month you paid for, then stops. Your contacts, emails and replies
          stay, and you can choose a subscription again any time.
        </ConfirmPanel>
      ) : null}
      {step.kind === 'pick' ? (
        <PlanPicker
          current={chosen}
          picked={picked}
          onPick={setPicked}
          saveLabel={paying ? 'Save my subscription' : 'Continue to payment'}
          busy={change.isPending || waiting}
          onSave={() => {
            if (!picked) return;
            if (paying) change.mutate(picked);
            else setStep({ kind: 'pay', lookupKey: picked });
          }}
          onClose={close}
          changeNote={
            paying
              ? 'A bigger subscription starts now: you pay the difference for the rest of this month. A smaller one starts at your next payment.'
              : undefined
          }
        />
      ) : null}
      {step.kind === 'pay' && billing.publishableKey ? (
        <Modal title="Pay for your subscription" onClose={close} locked={payInProgress}>
          <SecureCardForm
            publishableKey={billing.publishableKey}
            startSession={startSession}
            mode="pay"
            submitLabel="Pay"
            busyLabel="Paying…"
            onBusyChange={setPayInProgress}
            payerName={payerName}
            onDone={paid}
          />
        </Modal>
      ) : null}
    </SettingsSection>
  );
}

/** After a change: a bigger plan has started; a smaller one says when it starts. */
function changedMessage(billing: Billing | undefined): string {
  const next = billing?.nextPlan;
  if (next) {
    const when = formatLongDate(new Date(next.startsAt));
    return `You’ll move to ${formatNumber(next.emailsPerMonth)} emails a month on ${when}.`;
  }
  const plan = billing?.plan;
  return plan
    ? `Your subscription is now ${formatNumber(plan.emailsPerMonth)} emails a month.`
    : 'Subscription changed.';
}

/** The one thing that needs attention, above the plan: trial over, payment failed, or sending stopped. */
function StateNotice({ billing, isOwner }: { billing: Billing; isOwner: boolean }) {
  const { waiting, waitFor } = useWaitForBilling();
  // Charges the unpaid invoice now; loads until Stripe's webhook says the plan is active again.
  const pay = useAction({
    run: async () => {
      const reply = await payNow();
      await finishCardCheck(billing.publishableKey, reply.cardCheckSecret);
    },
    invalidates: [],
    failure: 'Sorry, we couldn’t take the payment. Try again.',
    onSuccess: async () => {
      const done = await waitFor((next) => next.state === 'active');
      showToast(done ? 'Thanks! Your payment went through.' : 'Thanks! It will show in a moment.', 'success');
    },
  });
  const payButton =
    isOwner && billing.owing ? (
      <Button size="sm" loading={pay.isPending || waiting} onClick={() => pay.mutate()}>
        Pay now
      </Button>
    ) : null;
  if (billing.state === 'trial_ended') {
    return (
      <Notice tone="attention">
        Your free trial has ended. Nothing is being sent. Choose a subscription to start again.
      </Notice>
    );
  }
  if (billing.state === 'payment_due') {
    return (
      <Notice tone="attention" action={payButton}>
        Your last payment didn’t go through. Pay now, or we’ll try your card again; change it below if it has expired.
      </Notice>
    );
  }
  if (billing.state === 'stopped' && billing.owing) {
    return (
      <Notice tone="attention" action={payButton}>
        Sending is stopped because your last payment didn’t go through. Pay now to start again.
      </Notice>
    );
  }
  if (billing.state === 'stopped') {
    return (
      <Notice tone="attention">
        Sending is stopped because your subscription isn’t paid. Choose a subscription to start again.
      </Notice>
    );
  }
  return null;
}
