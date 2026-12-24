import type { ReactNode } from 'react';
import { Reveal } from '@/components/motion/Reveal';
import { FAQS } from '@/constants/content';
import { PageSection, SectionHeader } from './SectionHeader';

/** Native <details>: keyboard and screen reader friendly with no script. */
export default function FaqList() {
  return (
    // biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.faq.
    <PageSection id="faq">
      <div className="grid gap-x-16 min-[960px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-[960px]:sticky min-[960px]:top-24 min-[960px]:self-start">
          <SectionHeader
            eyebrow="FAQ"
            title={
              <>
                Questions, <em>answered</em>
              </>
            }
            intro="The short answers to what people ask before they start. Open any question for the details."
          />
        </div>
        <Reveal className="border-line border-t">
          {FAQS.map((faq) => (
            <FaqItem key={faq.question} question={faq.question}>
              {faq.answer}
            </FaqItem>
          ))}
          <FaqItem question="What does Leadoko cost?">
            Nothing. Leadoko is free. You bring your own Hunter, Anthropic and MillionVerifier keys, and those providers
            bill you directly for what you use. Keys are stored encrypted and never shown again, only their last 4
            characters.
          </FaqItem>
        </Reveal>
      </div>
    </PageSection>
  );
}

function FaqItem({ question, children }: { question: string; children: ReactNode }) {
  return (
    <details className="group border-line border-b">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-base [&::-webkit-details-marker]:hidden">
        {question}
        <span
          aria-hidden
          className="relative size-3 shrink-0 transition-transform duration-200 before:absolute before:top-1/2 before:left-0 before:h-[1.5px] before:w-3 before:-translate-y-1/2 before:bg-current before:content-[''] after:absolute after:top-0 after:left-1/2 after:h-3 after:w-[1.5px] after:-translate-x-1/2 after:bg-current after:content-[''] group-open:rotate-45"
        />
      </summary>
      <p className="max-w-[62ch] pb-4 text-[15px] text-muted">{children}</p>
    </details>
  );
}
