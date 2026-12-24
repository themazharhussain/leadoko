import Link from 'next/link';
import type { ReactNode } from 'react';
import { ROUTES } from '../../constants/routes';
import Brand from '../ui/Brand';
import ModeToggle from '../ui/ModeToggle';
import SiteHeaderBar from './SiteHeaderBar';
import SiteMenu from './SiteMenu';
import { HEADER_PILL, MENU_ROW } from './siteHeaderStyles';

type SiteHeaderProps = {
  /** The page opens on a night sky: light text until the bar lifts off the top. */
  overNight?: boolean;
  /** The right end: who is signed in, or the way to sign in. Passed in, as shared code knows nothing of accounts. */
  account: ReactNode;
  /** The account's link inside the phone menu. */
  menuAccount: ReactNode;
};

const SECTION_LINKS = [
  { label: 'How it works', href: ROUTES.howItWorks },
  { label: 'Pricing', href: ROUTES.pricing },
  { label: 'Questions', href: ROUTES.faq },
] as const;

/** The website's bar: logo, section links, a day/night switch and the one red button. On phones the links fold into a menu. */
export default function SiteHeader({ overNight = false, account, menuAccount }: SiteHeaderProps) {
  return (
    <SiteHeaderBar overNight={overNight}>
      <Brand />

      <nav aria-label="Main" className="flex items-center gap-1 text-[15px] max-[860px]:hidden">
        {SECTION_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className={HEADER_PILL}>
            {link.label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-1.5 justify-self-end text-[15px]">
        <span className="mr-1 max-[860px]:hidden">
          <ModeToggle />
        </span>
        {account}
        <SiteMenu>
          {SECTION_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={MENU_ROW}>
              {link.label}
            </Link>
          ))}
          {menuAccount}
          <span className="mt-2 flex items-center justify-between border-line border-t px-4 pt-3 pb-1 text-muted">
            Day or night
            <ModeToggle />
          </span>
        </SiteMenu>
      </div>
    </SiteHeaderBar>
  );
}
