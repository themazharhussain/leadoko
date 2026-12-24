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

/** Three numbered steps, each with a small panel of what you will see. */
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
      <RevealGroup stagger={0.14} className="grid gap-4 min-[860px]:grid-cols-3">
        {STEPS.map((step, index) => (
          <RevealItem key={step.title} className="grid content-start gap-5 rounded-xl border border-line bg-panel p-5">
            <div className="grid gap-3">
              <span className="font-mono text-brand-strong text-sm">{String(index + 1).padStart(2, '0')}</span>
              <h3 className="font-heading font-semibold text-lg">{step.title}</h3>
              <p className="text-[15px] text-muted">{step.text}</p>
            </div>
            <div className="mt-auto">{VISUALS[index]}</div>
          </RevealItem>
        ))}
      </RevealGroup>
    </PageSection>
  );
}
