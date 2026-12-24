import { PageSection, SectionHeader } from '@/components/home/SectionHeader';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import BentoCard from './BentoCard';
import ConnectMini from './ConnectMini';
import FollowUpsMini from './FollowUpsMini';
import GuardrailsMini from './GuardrailsMini';
import LeadsMini from './LeadsMini';
import RepliesMini from './RepliesMini';

/** The feature grid: each card has a small live picture that plays when it scrolls into view. */
export default function FeatureBento() {
  return (
    // biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.features.
    <PageSection id="features" className="pt-8">
      <SectionHeader
        eyebrow="Features"
        title={
          <>
            Everything cold email needs, <em>in one place</em>
          </>
        }
        intro="From finding the right person to reading the replies, Leadoko handles the work in between."
      />
      <RevealGroup stagger={0.1} className="grid gap-5 min-[860px]:grid-cols-6">
        <RevealItem className="min-[860px]:col-span-4">
          <BentoCard
            title="Finds the right people, verifies every email"
            text="Describe who you want to reach. Leadoko finds the companies and the right person at each, and checks every address before anything is sent."
            className="h-full"
          >
            <LeadsMini />
          </BentoCard>
        </RevealItem>
        <RevealItem className="min-[860px]:col-span-2">
          <BentoCard
            title="Campaigns with follow-ups"
            text="One campaign sends the first email and three follow-ups for you."
            className="h-full"
          >
            <FollowUpsMini />
          </BentoCard>
        </RevealItem>
        <RevealItem className="min-[860px]:col-span-3">
          <BentoCard
            title="One place for interested replies"
            text="Out of office and no-thanks replies stay out of the way. The people who want to talk are in one inbox."
            className="h-full"
          >
            <RepliesMini />
          </BentoCard>
        </RevealItem>
        <RevealItem className="min-[860px]:col-span-3">
          <BentoCard
            title="Sending guardrails"
            text="Daily limits per inbox, sending hours, and opt-outs that are always respected."
            className="h-full"
          >
            <GuardrailsMini />
          </BentoCard>
        </RevealItem>
        <RevealItem className="min-[860px]:col-span-6">
          <BentoCard
            title="Connect any inbox"
            text="Use Google Workspace, Microsoft 365 or any IMAP/SMTP mailbox. Connect as many as you like, they are free."
          >
            <ConnectMini />
          </BentoCard>
        </RevealItem>
      </RevealGroup>
    </PageSection>
  );
}
