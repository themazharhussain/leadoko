import { FIND_FACTS, READY_FACTS, SEND_FACTS } from '../constants/content';
import AppShowcase from './AppShowcase';
import CompareTable from './CompareTable';
import FactGrid from './FactGrid';
import FaqList from './FaqList';
import FinalCta from './FinalCta';
import InboxGlimpse from './InboxGlimpse';
import LineSection, { SectionLede, SectionNote, SectionTitle } from './LineSection';
import ExamplePrompts from './launch/ExamplePrompts';
import PainList from './PainList';
import PricingSection from './PricingSection';
import ReplyRules from './ReplyRules';

/** Every section that hangs off the kite line, top to bottom. */
export default function HowItWorks() {
  return (
    <>
      <LineSection label="Ground" sublabel="sound familiar?">
        <SectionTitle>Finding new customers takes forever.</SectionTitle>
        <PainList />
      </LineSection>

      <LineSection label="Launch" sublabel="step 1">
        <SectionTitle>Write one sentence.</SectionTitle>
        <SectionLede>
          Say who you want to reach and why. A sector, a town, a job title, a reason to talk. That’s the whole brief.
        </SectionLede>
        <ExamplePrompts />
      </LineSection>

      <LineSection label="Lift" sublabel="step 2">
        <SectionTitle>We find the people.</SectionTitle>
        <SectionLede>
          Leadoko builds the list of organisations, works out the best person to speak to at each one, and checks every
          email address before anything goes out.
        </SectionLede>
        <FactGrid facts={FIND_FACTS} />
      </LineSection>

      <LineSection label="Line" sublabel="step 3">
        <SectionTitle>It sends from your own email accounts.</SectionTitle>
        <SectionLede>
          Tell us how many emails a day you want to send and we’ll tell you exactly how many domains and email accounts
          to get. Link them to Leadoko with a Google or Microsoft sign in, and emails and follow ups go out at a steady
          daily pace. Replies come back to you like any other email.
        </SectionLede>
        <FactGrid facts={SEND_FACTS} />
      </LineSection>

      <LineSection label="Landing" sublabel="step 4">
        <SectionTitle>Only the yeses reach you.</SectionTitle>
        <SectionLede>
          Leadoko reads every reply and decides what happens next. You never wade through the noise.
        </SectionLede>
        <ReplyRules />
        <InboxGlimpse />
      </LineSection>

      <LineSection label="Ready" sublabel="warmed up for you">
        <SectionTitle>We get your email accounts ready.</SectionTitle>
        <SectionLede>
          New email accounts need time before they can send safely. Leadoko warms up every account you link for 30 days
          and checks its health every day, so your emails land in inboxes, not spam. When an account is ready, your
          campaigns start sending from it.
        </SectionLede>
        <SectionNote>
          Below is the real dashboard, not a picture. Click around, it’s a working preview with example data.
        </SectionNote>
        <FactGrid facts={READY_FACTS} />
      </LineSection>

      <AppShowcase />

      <LineSection label="Before" sublabel="and after">
        <SectionTitle>An afternoon of admin, or one sentence.</SectionTitle>
        <CompareTable />
      </LineSection>

      {/* biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.pricing. */}
      <LineSection id="pricing" label="Pricing" sublabel="monthly">
        <PricingSection />
      </LineSection>

      {/* biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.faq. */}
      <LineSection id="faq" label="Questions" sublabel="quick answers">
        <SectionTitle>Good questions.</SectionTitle>
        <FaqList />
      </LineSection>

      <LineSection label="You" sublabel="holding the line" end>
        <FinalCta />
      </LineSection>
    </>
  );
}
