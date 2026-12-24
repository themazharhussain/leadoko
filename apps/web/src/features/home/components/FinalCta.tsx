import { TickIcon } from '@leadoko/ui/components/icons';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { RISK_REMOVERS } from '../constants/content';
import { SectionTitle } from './LineSection';

export default function FinalCta() {
  return (
    <>
      <SectionTitle className="text-[clamp(36px,6vw,80px)]">Go to bed tonight with your kite flying.</SectionTitle>
      <p className="text-[19px] text-muted">Set it up in ten minutes. Wake up to people who want to talk to you.</p>
      <div className="flex flex-wrap items-center gap-3">
        <ButtonLink href={ROUTES.signUp}>Start free for {SITE.trialDays} days</ButtonLink>
        <ButtonLink href={ROUTES.howItWorks} variant="ghost">
          See how it works
        </ButtonLink>
      </div>
      <div className="flex flex-wrap gap-x-[22px] gap-y-2 text-[15px] text-muted">
        {RISK_REMOVERS.map((item) => (
          <span key={item} className="inline-flex items-center gap-1.5">
            <TickIcon className="size-4 stroke-[2.2] text-red" />
            {item}
          </span>
        ))}
      </div>
    </>
  );
}
