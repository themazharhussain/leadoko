import { TickIcon } from '@leadoko/ui/components/icons';
import Container from '@leadoko/ui/components/layout/Container';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { Reveal } from '@/components/motion/Reveal';
import { RISK_REMOVERS } from '@/constants/content';
import Aurora from './hero/Aurora';

/** The closing band: one thing left to do. */
export default function FinalCta() {
  return (
    <Container className="pb-20 min-[860px]:pb-28">
      <Reveal>
        <div
          data-mode="dark"
          className="relative grid justify-items-center gap-6 overflow-hidden rounded-[32px] bg-hero px-5 py-16 text-center text-ink min-[860px]:rounded-[40px] min-[860px]:py-24"
        >
          <Aurora />
          <h2 className="relative max-w-[16ch] font-normal font-serif-display text-[clamp(38px,6vw,68px)] leading-[1.04]">
            Ready for your first{' '}
            <em className="bg-gradient-to-r from-brand-strong to-accent-ink bg-clip-text pr-1 text-transparent italic">
              replies?
            </em>
          </h2>
          <p className="relative max-w-[46ch] text-balance text-[19px] text-muted">
            Connect an inbox, say who you want to reach, and Leadoko takes it from there.
          </p>
          <div className="relative flex flex-wrap justify-center gap-3">
            <ButtonLink href={ROUTES.signUp} variant="light" size="lg">
              Start free for {SITE.trialDays} days
            </ButtonLink>
            <ButtonLink href={ROUTES.howItWorks} variant="glass" size="lg">
              See how it works
            </ButtonLink>
          </div>
          <ul className="relative flex flex-wrap justify-center gap-x-6 gap-y-2 text-[15px] text-muted">
            {RISK_REMOVERS.map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <TickIcon className="size-4 stroke-[2.2] text-mint" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </Container>
  );
}
