import Meter from '@leadoko/ui/components/ui/Meter';
import { VAT_REGISTERED } from '@leadoko/ui/constants/pricing';
import { formatNumber } from '@leadoko/ui/utils/format';
import { DemoMailboxes } from './DemoTables';
import { DEMO_PLAN } from './demoData';

/** Settings: the plan card (what it costs, how much of this month is used), then the email accounts. */
export default function DemoSettings() {
  const usage = `${formatNumber(DEMO_PLAN.used)} of ${formatNumber(DEMO_PLAN.allowance)}`;

  return (
    <>
      <section className="grid gap-4 rounded-xl border border-line bg-panel p-5">
        <h3 className="font-bold font-heading text-lg">{DEMO_PLAN.name} plan</h3>
        <p>
          <b>{DEMO_PLAN.price}</b>{' '}
          <span className="text-muted text-sm">
            {VAT_REGISTERED ? 'plus VAT, ' : ''}renews on {DEMO_PLAN.renews}
          </span>
        </p>
        <div className="grid gap-2">
          <p className="flex justify-between text-[15px]">
            Emails sent this month <b className="tabular-nums">{usage}</b>
          </p>
          <Meter value={DEMO_PLAN.used / DEMO_PLAN.allowance} label={`${usage} emails used`} className="h-2.5" />
        </div>
        <p className="text-muted text-sm">
          If you run out, follow-ups still go out and new people wait for next month.
        </p>
      </section>
      <DemoMailboxes />
    </>
  );
}
