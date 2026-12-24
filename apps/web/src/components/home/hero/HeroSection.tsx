import { ArrowRightIcon } from '@leadoko/ui/components/icons';
import Container from '@leadoko/ui/components/layout/Container';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import HeroTerminal from './HeroTerminal';
import ProviderMarquee from './ProviderMarquee';

/** The page's first screen: near-black, a faint grid fading at the edges, and a soft violet glow behind the headline. */
export default function HeroSection() {
  return (
    <section className="relative overflow-hidden border-line border-b">
      <div aria-hidden className="bg-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden
        className="glow-violet pointer-events-none absolute top-[-260px] left-1/2 h-[560px] w-[900px] max-w-none -translate-x-1/2"
      />

      <Container className="grid items-center gap-12 pt-16 pb-14 min-[1000px]:grid-cols-[1.05fr_0.95fr] min-[1000px]:gap-14 min-[1000px]:pt-24 min-[1000px]:pb-20">
        <RevealGroup
          onMount
          stagger={0.1}
          delay={0.05}
          className="grid min-w-0 content-start justify-items-start gap-6"
        >
          <RevealItem>
            <span className="eyebrow inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-muted">
              <span className="size-1.5 rounded-full bg-mint" />
              {SITE.trialDays} day free trial, no card needed
            </span>
          </RevealItem>
          <RevealItem>
            <h1 className="font-display text-[clamp(40px,6vw,72px)] leading-[1.02]">
              Say who you want to reach. <span className="text-brand-strong">Leadoko does the rest.</span>
            </h1>
          </RevealItem>
          <RevealItem>
            <p className="max-w-[500px] text-[clamp(16px,1.5vw,18px)] text-muted leading-[1.6]">
              Leadoko finds the right companies and the right person at each, verifies every email address, then sends
              your campaign and follow-ups from your own inboxes.
            </p>
          </RevealItem>
          <RevealItem className="flex flex-wrap gap-3">
            <ButtonLink href={ROUTES.signUp} variant="primary" size="lg">
              Start free trial
              <ArrowRightIcon className="size-4" />
            </ButtonLink>
            <ButtonLink href={ROUTES.howItWorks} variant="outline" size="lg">
              See how it works
            </ButtonLink>
          </RevealItem>
        </RevealGroup>

        <HeroTerminal />
      </Container>

      <Container className="pb-10">
        <ProviderMarquee />
      </Container>
    </section>
  );
}
