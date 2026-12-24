import { FIND_FACTS, READY_FACTS, SEND_FACTS } from '../constants/content';
import { SendingGlimpse, WarmUpGlimpse } from './AccountGlimpses';
import CompareTable from './CompareTable';
import FaqList from './FaqList';
import InboxGlimpse from './InboxGlimpse';
import ExamplePrompts from './launch/ExamplePrompts';
import PageSection, { LineKnot, LineLabel, SectionHeading, SectionTitle } from './PageSection';
import PainList from './PainList';
import PeopleGlimpse from './PeopleGlimpse';
import PricingSection from './PricingSection';
import ReplyRules from './ReplyRules';
import StepCard from './StepCard';

/** Everything between the app preview and the last call to action, top to bottom. */
export default function HowItWorks() {
  return (
    <>
      <PageSection>
        <SectionHeading label="Ground" sublabel="sound familiar?" title="Finding new customers takes forever." />
        <PainList />
      </PageSection>

      {/* biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.howItWorks. */}
      <PageSection id="how">
        <SectionTitle className="mb-10 max-w-[18ch] min-[860px]:mb-14">
          Leadoko does all of it for you. You just say who.
        </SectionTitle>
        <Steps />
      </PageSection>

      <PageSection>
        <SectionHeading label="Before" sublabel="and after" title="An afternoon of admin, or one sentence." />
        <CompareTable />
      </PageSection>

      {/* biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.pricing. */}
      <PageSection id="pricing">
        <PricingSection />
      </PageSection>

      {/* biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.faq. */}
      <PageSection id="faq">
        <div className="relative grid gap-8 min-[1000px]:grid-cols-[0.75fr_1.25fr] min-[1000px]:gap-16">
          <LineKnot />
          <div className="grid content-start gap-4 min-[1000px]:sticky min-[1000px]:top-28 min-[1000px]:self-start">
            <LineLabel label="Questions" sublabel="quick answers" />
            <SectionTitle>Good questions.</SectionTitle>
          </div>
          <FaqList />
        </div>
      </PageSection>
    </>
  );
}

/** The four steps, then getting accounts ready. Each card's sky is a little later in the night. */
function Steps() {
  return (
    <div className="grid gap-5">
      <div className="relative grid gap-5 min-[860px]:grid-cols-[0.85fr_1.15fr]">
        <LineKnot />
        <StepCard
          label="Launch"
          sublabel="step 1"
          title="Write one sentence."
          text="Say who you want to reach and why. A sector, a town, a job title, a reason to talk. That’s the whole brief."
          sky="dusk"
          picture={<ExamplePrompts />}
        />
        <StepCard
          label="Lift"
          sublabel="step 2"
          title="We find the people."
          text="Leadoko builds the list of organisations, works out the best person to speak to at each one, and checks every email address before anything goes out."
          sky="night"
          picture={<PeopleGlimpse />}
          facts={FIND_FACTS}
        />
      </div>

      <div className="relative">
        <LineKnot />
        <StepCard
          wide
          label="Line"
          sublabel="step 3"
          title="It sends from your own email accounts."
          text="Tell us how many emails a day you want to send and we’ll tell you exactly how many domains and email accounts to get. Link them to Leadoko with a Google or Microsoft sign in, and emails and follow ups go out at a steady daily pace. Replies come back to you like any other email."
          sky="smallHours"
          picture={<SendingGlimpse />}
          facts={SEND_FACTS}
        />
      </div>

      <div className="relative">
        <LineKnot />
        <StepCard
          wide
          flip
          label="Landing"
          sublabel="step 4"
          title="Only the yeses reach you."
          text="Leadoko reads every reply and decides what happens next. You never wade through the noise."
          sky="dawn"
          picture={<InboxGlimpse />}
        >
          <ReplyRules />
        </StepCard>
      </div>

      <div className="relative">
        <LineKnot />
        <StepCard
          wide
          label="Ready"
          sublabel="warmed up for you"
          title="We get your email accounts ready."
          text="New email accounts need time before they can send safely. Leadoko warms up every account you link for 30 days and checks its health every day, so your emails land in inboxes, not spam. When an account is ready, your campaigns start sending from it."
          sky="firstLight"
          picture={<WarmUpGlimpse />}
          facts={READY_FACTS}
        />
      </div>
    </div>
  );
}
