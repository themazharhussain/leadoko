import type { ReactNode } from 'react';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import { STEPS } from '@/constants/content';
import { PageSection, SectionHeader } from './SectionHeader';
import { ConnectVisual, DescribeVisual, RepliesVisual } from './StepVisuals';

const VISUALS: readonly ReactNode[] = [
  <ConnectVisual key="connect" />,
  <DescribeVisual key="describe" />,
  <RepliesVisual key="replies" />,
];

/** Three steps, each with a small picture of what you will see. */
export default function HowItWorks() {
  return (
    // biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.howItWorks.
    <PageSection id="how">
      <SectionHeader
        eyebrow="How it works"
        title={
          <>
            Three steps to <em>your first replies</em>
          </>
        }
        intro="No spreadsheets, no list buying, no copy and paste."
      />
      <RevealGroup stagger={0.14} className="grid gap-5 min-[860px]:grid-cols-3">
        {STEPS.map((step, index) => (
          <RevealItem key={step.title} className="grid content-start gap-5 rounded-3xl border border-line bg-panel p-6">
            <div className="grid gap-3">
              <span className="grid size-9 place-items-center rounded-full bg-brand font-mono font-semibold text-sm text-white">
                {index + 1}
              </span>
              <h3 className="font-heading font-semibold text-xl">{step.title}</h3>
              <p className="text-muted">{step.text}</p>
            </div>
            <div className="mt-auto">{VISUALS[index]}</div>
          </RevealItem>
        ))}
      </RevealGroup>
    </PageSection>
  );
}
