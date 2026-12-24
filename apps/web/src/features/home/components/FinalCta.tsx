import { KiteMark, TickIcon } from '@leadoko/ui/components/icons';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { RISK_REMOVERS } from '../constants/content';
import PageSection, { LineKnot, LineLabel, SectionTitle } from './PageSection';

/** The end of the line, and of the night: dawn, with one thing left to do. */
export default function FinalCta() {
  return (
    <PageSection className="pb-20 min-[860px]:pb-28">
      <div className="relative">
        <LineKnot end className="top-10" />
        <div
          data-mode="dark"
          className="grid justify-items-center gap-6 rounded-3xl bg-dawn px-5 pt-14 pb-24 text-center text-white min-[860px]:rounded-[40px] min-[860px]:pt-20 min-[860px]:pb-36"
        >
          <KiteMark className="h-16 w-12" />
          <LineLabel label="You" sublabel="holding the line" />
          <SectionTitle className="max-w-[14ch] text-[clamp(38px,6.4vw,80px)] leading-[1.02]">
            Go to bed tonight with your kite flying.
          </SectionTitle>
          <p className="max-w-[44ch] text-balance text-[19px]">
            Set it up in ten minutes. Wake up to people who want to talk to you.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <ButtonLink href={ROUTES.signUp} variant="kite">
              Start free for {SITE.trialDays} days
            </ButtonLink>
            <ButtonLink href={ROUTES.howItWorks} variant="paper">
              See how it works
            </ButtonLink>
          </div>
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-[15px]">
            {RISK_REMOVERS.map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <TickIcon className="size-4 stroke-[2.2]" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </PageSection>
  );
}
