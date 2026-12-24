'use client';

import SegmentedControl from '@leadoko/ui/components/ui/SegmentedControl';
import { CURRENCIES, PRICING, SAFE_DAILY_PER_MAILBOX, TOP_TIER } from '@leadoko/ui/constants/pricing';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { usePlanChoice } from '@leadoko/ui/hooks/usePlanChoice';
import { formatNumber, formatPerUnit, formatPrice } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { SectionNote } from './LineSection';
import PlanSlider from './PlanSlider';

const CURRENCY_OPTIONS = CURRENCIES.map((code) => ({ value: code, label: `${PRICING[code].symbol} ${code}` }));

/** Pay for emails sent; mailboxes and campaigns are unlimited. Always opens on £79 (GBP, 1,000 emails). */
export default function PricingSection() {
  const plan = usePlanChoice();
  const { symbol, minorUnit, plusVat } = plan.pricing;

  return (
    <>
      <SegmentedControl label="Currency" options={CURRENCY_OPTIONS} value={plan.currency} onChange={plan.setCurrency} />

      <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5">
        <span className="font-heading font-extrabold text-[clamp(56px,8vw,104px)] tabular-nums leading-[0.95] tracking-[-0.03em]">
          {formatPrice(symbol, plan.monthlyPrice)}
        </span>
        <span className="text-lg text-muted">a month{plusVat ? ' + VAT' : ''}</span>
      </div>

      <PlanSlider tierIndex={plan.tierIndex} onChange={plan.setTierIndex} />

      <dl className="grid gap-4 border-line border-t pt-5 tabular-nums min-[860px]:grid-cols-3">
        <Include value="∞" label="email accounts, free" />
        <Include value={formatPerUnit(plan.monthlyPrice, plan.emails, minorUnit)} label="per email sent" />
        <Include value="∞" label="campaigns" />
      </dl>

      <p className="text-lg">
        If just <b className="text-red">one yes</b> turns into a customer, it has probably paid for itself.
      </p>

      <SectionNote>
        Link as many of your own email accounts as you like, and we’ll warm them all up for free. You only pay for the
        emails we send, and follow ups count as emails. More email accounts just means your emails go out faster, at a
        safe {SAFE_DAILY_PER_MAILBOX} a day each. Sending more than {formatNumber(TOP_TIER)} a month?{' '}
        <Link href={ROUTES.faq}>Talk to us</Link>. No contract: if you don’t like us, we’ll take your kite down.
      </SectionNote>
    </>
  );
}

function Include({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="font-medium font-mono text-[22px]">{value}</dd>
      <dd className="text-muted text-sm">{label}</dd>
    </div>
  );
}

/** The plan's first-tier price, for copy elsewhere on the page ("from £79 a month"). */
export function FirstTierPrice() {
  const { pricing } = usePlanChoice();

  return <>{formatPrice(pricing.symbol, pricing.monthly[0])}</>;
}
