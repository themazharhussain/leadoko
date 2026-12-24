'use client';

import { ArrowRightIcon } from '@leadoko/ui/components/icons';
import Container from '@leadoko/ui/components/layout/Container';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import LaunchProvider from '@/components/home/launch/LaunchProvider';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import Aurora from './Aurora';
import HeroPreview from './HeroPreview';
import ProviderMarquee from './ProviderMarquee';

/** The dark gradient the page opens on. It runs up behind the floating header. */
export default function HeroSection() {
  return (
    <section data-mode="dark" className="relative -mt-[76px] overflow-hidden bg-hero pt-[76px] text-ink">
      <Aurora />

      <LaunchProvider>
        <Container className="grid items-center gap-14 pt-12 pb-16 min-[1000px]:grid-cols-[1fr_1fr] min-[1000px]:gap-16 min-[1000px]:pt-20 min-[1000px]:pb-64">
          <RevealGroup onMount stagger={0.12} delay={0.1} className="grid min-w-0 content-start gap-7">
            <RevealItem>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 font-medium text-[13px] text-ink backdrop-blur">
                <span className="size-1.5 rounded-full bg-mint" />
                {SITE.trialDays} day free trial, no card needed
              </span>
            </RevealItem>
            <RevealItem>
              <h1 className="font-normal font-serif-display text-[clamp(42px,6.2vw,76px)] leading-[1.02]">
                Say who you want to reach.{' '}
                <em className="bg-gradient-to-r from-brand-strong to-accent-ink bg-clip-text pr-1 text-transparent italic">
                  Leadoko does the rest.
                </em>
              </h1>
            </RevealItem>
            <RevealItem>
              <p className="max-w-[520px] text-[clamp(17px,1.6vw,19px)] text-muted leading-[1.6]">
                Leadoko finds the right companies and the right person at each, verifies every email address, then sends
                your campaign and follow-ups from your own inboxes.
              </p>
            </RevealItem>
            <RevealItem className="flex flex-wrap gap-3">
              <ButtonLink href={ROUTES.signUp} variant="light" size="lg" className="px-7">
                Start free trial
                <ArrowRightIcon className="size-4" />
              </ButtonLink>
              <ButtonLink href={ROUTES.howItWorks} variant="glass" size="lg">
                See how it works
              </ButtonLink>
            </RevealItem>
          </RevealGroup>

          <HeroPreview />
        </Container>
      </LaunchProvider>

      <Container className="pb-28 min-[1000px]:pb-32">
        <ProviderMarquee />
      </Container>
    </section>
  );
}
