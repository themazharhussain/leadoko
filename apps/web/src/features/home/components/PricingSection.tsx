'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import SegmentedControl from '@leadoko/ui/components/ui/SegmentedControl';
import { CURRENCIES, PRICING, SAFE_DAILY_PER_MAILBOX, TOP_TIER } from '@leadoko/ui/constants/pricing';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { usePlanChoice } from '@leadoko/ui/hooks/usePlanChoice';
import { formatNumber, formatPerUnit, formatPrice } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { LineKnot, LineLabel } from './PageSection';
import PlanSlider from './PlanSlider';

const CURRENCY_OPTIONS = CURRENCIES.map((code) => ({ value: code, label: `${PRICING[code].symbol} ${code}` }));

/** Pay for emails sent; mailboxes and campaigns are unlimited. Always opens on £79 (GBP, 1,000 emails). */
export default function PricingSection() {
  const plan = usePlanChoice();
  const { symbol, minorUnit, plusVat } = plan.pricing;

  return (
    <div className="relative">
      <LineKnot />
      <LineLabel label="Pricing" sublabel="monthly" />

      <div className="mt-5 grid overflow-hidden rounded-3xl border border-line bg-panel min-[1000px]:grid-cols-[1.25fr_0.75fr]">
        <div className="grid min-w-0 content-start gap-9 p-6 min-[600px]:p-10">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <h2 className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-bold font-heading text-[clamp(64px,8vw,104px)] tabular-nums leading-[0.95] tracking-[-0.05em]">
                {formatPrice(symbol, plan.monthlyPrice)}
              </span>
              <span className="text-lg text-muted">a month{plusVat ? ' + VAT' : ''}</span>
            </h2>
            <SegmentedControl
              variant="pills"
              label="Currency"
              options={CURRENCY_OPTIONS}
              value={plan.currency}
              onChange={plan.setCurrency}
            />
          </div>

          <PlanSlider tierIndex={plan.tierIndex} onChange={plan.setTierIndex} />

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <ButtonLink href={ROUTES.signUp} variant="kite">
              Start free for {SITE.trialDays} days
            </ButtonLink>
            <p className="max-w-[34ch] text-[15px] text-muted leading-normal">
              If just <b className="text-red-ink">one yes</b> turns into a customer, it has probably paid for itself.
            </p>
          </div>
        </div>

        <dl className="grid content-center border-line bg-hover px-6 py-3 tabular-nums max-[999px]:border-t min-[600px]:px-10 min-[1000px]:border-l">
          <Include value="∞" label="email accounts, free" />
          <Include value={formatPerUnit(plan.monthlyPrice, plan.emails, minorUnit)} label="per email sent" />
          <Include value="∞" label="campaigns" />
        </dl>
      </div>

      <p className="mt-6 max-w-[86ch] text-[15px] text-muted">
        Link as many of your own email accounts as you like, and we’ll warm them all up for free. You only pay for the
        emails we send, and follow ups count as emails. More email accounts just means your emails go out faster, at a
        safe {SAFE_DAILY_PER_MAILBOX} a day each. Sending more than {formatNumber(TOP_TIER)} a month?{' '}
        <Link href={ROUTES.faq} className="text-ink underline underline-offset-2">
          Talk to us
        </Link>
        . No contract: if you don’t like us, we’ll take your kite down.
      </p>
    </div>
  );
}

function Include({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-4 border-line border-b py-5 last:border-b-0">
      <dt className="order-last text-muted">{label}</dt>
      <dd className="min-w-[76px] font-bold font-heading text-3xl tracking-[-0.03em]">{value}</dd>
    </div>
  );
}

/** The plan's first-tier price, for copy elsewhere on the page ("from £79 a month"). */
export function FirstTierPrice() {
  const { pricing } = usePlanChoice();

  return <>{formatPrice(pricing.symbol, pricing.monthly[0])}</>;
}
