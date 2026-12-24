'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { SAFE_DAILY_PER_MAILBOX, TOP_TIER } from '@leadoko/ui/constants/pricing';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { usePlanChoice } from '@leadoko/ui/hooks/usePlanChoice';
import { formatNumber, formatPerUnit, formatPrice } from '@leadoko/ui/utils/format';
import Link from 'next/link';
import { Reveal } from '@/components/motion/Reveal';
import PlanSlider from './PlanSlider';
import { PageSection, SectionHeader } from './SectionHeader';

/** Pay for emails sent; inboxes and campaigns are unlimited. Always opens on the first plan (1,000 emails). */
export default function PricingSection() {
  const plan = usePlanChoice();
  const { symbol, minorUnit, plusTax } = plan.pricing;

  return (
    // biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.pricing.
    <PageSection id="pricing">
      <SectionHeader
        eyebrow="Pricing"
        title={
          <>
            Pay for the emails you <em>send</em>
          </>
        }
        intro="Inboxes and campaigns are unlimited. Follow-ups count as emails."
      />

      <Reveal className="grid overflow-hidden rounded-3xl border border-line bg-panel shadow-lift min-[1000px]:grid-cols-[1.25fr_0.75fr]">
        <div className="grid min-w-0 content-start gap-9 p-6 min-[600px]:p-10">
          <h3 className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-normal font-serif-display text-[clamp(64px,8vw,96px)] tabular-nums leading-[0.95]">
              {formatPrice(symbol, plan.monthlyPrice)}
            </span>
            <span className="text-lg text-muted">a month{plusTax ? ' + tax' : ''}</span>
          </h3>

          <PlanSlider tierIndex={plan.tierIndex} onChange={plan.setTierIndex} />

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <ButtonLink href={ROUTES.signUp} variant="primary" size="lg">
              Start free for {SITE.trialDays} days
            </ButtonLink>
            <p className="max-w-[34ch] text-[15px] text-muted leading-normal">
              If just <b className="text-brand-strong">one yes</b> turns into a customer, it has probably paid for
              itself.
            </p>
          </div>
        </div>

        <dl className="grid content-center border-line bg-canvas px-6 py-3 tabular-nums max-[999px]:border-t min-[600px]:px-10 min-[1000px]:border-l">
          <Include value="∞" label="inboxes, free" />
          <Include value={formatPerUnit(plan.monthlyPrice, plan.emails, minorUnit)} label="per email sent" />
          <Include value="∞" label="campaigns" />
        </dl>
      </Reveal>

      <p className="mx-auto mt-6 max-w-[80ch] text-center text-[15px] text-muted">
        Connect as many of your own inboxes as you like. More inboxes means your emails go out faster, at a safe{' '}
        {SAFE_DAILY_PER_MAILBOX} a day each. Sending more than {formatNumber(TOP_TIER)} a month?{' '}
        <Link href={ROUTES.faq} className="text-ink underline underline-offset-2">
          Talk to us
        </Link>
        . No contract, cancel any time.
      </p>
    </PageSection>
  );
}

function Include({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-4 border-line border-b py-5 last:border-b-0">
      <dt className="order-last text-muted">{label}</dt>
      <dd className="min-w-[76px] font-mono font-semibold text-3xl tracking-tight">{value}</dd>
    </div>
  );
}

/** The plan's first-tier price, for copy elsewhere on the page ("from $99 a month"). */
export function FirstTierPrice() {
  const { pricing } = usePlanChoice();

  return <>{formatPrice(pricing.symbol, pricing.monthly[0])}</>;
}
