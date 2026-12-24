import { TickIcon } from '@leadoko/ui/components/icons';
import Container from '@leadoko/ui/components/layout/Container';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { Reveal } from '@/components/motion/Reveal';
import { RISK_REMOVERS } from '@/constants/content';

/** The closing band: one thing left to do. */
export default function FinalCta() {
  return (
    <Container className="pb-16 min-[860px]:pb-24">
      <Reveal>
        <div className="relative grid justify-items-center gap-5 overflow-hidden rounded-xl border border-line bg-panel px-5 py-14 text-center min-[860px]:py-20">
          <div aria-hidden className="bg-grid pointer-events-none absolute inset-0" />
          <div
            aria-hidden
            className="glow-violet pointer-events-none absolute -top-[300px] left-1/2 h-[520px] w-[820px] max-w-none -translate-x-1/2"
          />
          <h2 className="relative max-w-[16ch] font-display text-[clamp(34px,5vw,56px)] leading-[1.04]">
            Ready for your first <span className="text-brand-strong">replies?</span>
          </h2>
          <p className="relative max-w-[46ch] text-balance text-base text-muted">
            Connect an inbox, say who you want to reach, and Leadoko takes it from there.
          </p>
          <div className="relative flex flex-wrap justify-center gap-3">
            <ButtonLink href={ROUTES.signUp} variant="primary" size="lg">
              Start free for {SITE.trialDays} days
            </ButtonLink>
            <ButtonLink href={ROUTES.howItWorks} variant="outline" size="lg">
              See how it works
            </ButtonLink>
          </div>
          <ul className="relative flex flex-wrap justify-center gap-x-6 gap-y-2 font-mono text-muted text-xs">
            {RISK_REMOVERS.map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <TickIcon className="size-3.5 stroke-[2.2] text-mint" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </Container>
  );
}
