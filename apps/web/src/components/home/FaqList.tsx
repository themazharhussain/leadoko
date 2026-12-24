import type { ReactNode } from 'react';
import { Reveal } from '@/components/motion/Reveal';
import { FAQS } from '@/constants/content';
import { FirstTierPrice } from './PricingSection';
import { PageSection, SectionHeader } from './SectionHeader';

/** Native <details>: keyboard and screen reader friendly with no script. */
export default function FaqList() {
  return (
    // biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.faq.
    <PageSection id="faq">
      <SectionHeader
        eyebrow="FAQ"
        title={
          <>
            Questions, <em>answered</em>
          </>
        }
      />
      <Reveal className="mx-auto max-w-[800px] border-line border-t">
        {FAQS.map((faq) => (
          <FaqItem key={faq.question} question={faq.question}>
            {faq.answer}
          </FaqItem>
        ))}
        <FaqItem question="What happens after the free trial?">
          Your plan starts from <FirstTierPrice /> a month for 1,000 emails unless you cancel. There’s no contract, and
          you can cancel any time.
        </FaqItem>
      </Reveal>
    </PageSection>
  );
}

function FaqItem({ question, children }: { question: string; children: ReactNode }) {
  return (
    <details className="group border-line border-b">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-semibold text-lg [&::-webkit-details-marker]:hidden">
        {question}
        <span
          aria-hidden
          className="relative size-3 shrink-0 transition-transform duration-200 before:absolute before:top-1/2 before:left-0 before:h-[1.5px] before:w-3 before:-translate-y-1/2 before:bg-current before:content-[''] after:absolute after:top-0 after:left-1/2 after:h-3 after:w-[1.5px] after:-translate-x-1/2 after:bg-current after:content-[''] group-open:rotate-45"
        />
      </summary>
      <p className="max-w-[62ch] pb-5 text-[17px] text-muted">{children}</p>
    </details>
  );
}
