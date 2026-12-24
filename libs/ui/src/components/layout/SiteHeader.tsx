import Link from 'next/link';
import type { ReactNode } from 'react';
import { ROUTES } from '../../constants/routes';
import Brand from '../ui/Brand';
import SiteHeaderBar from './SiteHeaderBar';
import SiteMenu from './SiteMenu';
import { HEADER_PILL, MENU_ROW } from './siteHeaderStyles';

type SiteHeaderProps = {
  /** The page opens on a dark hero: light text until the bar lifts off the top. */
  overHero?: boolean;
  /** The right end: who is signed in, or the way to sign in. Passed in, as shared code knows nothing of accounts. */
  account: ReactNode;
  /** The account's link inside the phone menu. */
  menuAccount: ReactNode;
};

const SECTION_LINKS = [
  { label: 'How it works', href: ROUTES.howItWorks },
  { label: 'Features', href: ROUTES.features },
  { label: 'Pricing', href: ROUTES.pricing },
  { label: 'FAQ', href: ROUTES.faq },
] as const;

/** The website's bar: logo, section links and the one main button. On phones the links fold into a menu. */
export default function SiteHeader({ overHero = false, account, menuAccount }: SiteHeaderProps) {
  return (
    <SiteHeaderBar overHero={overHero}>
      <Brand />

      <nav aria-label="Main" className="flex items-center gap-1 text-[15px] max-[860px]:hidden">
        {SECTION_LINKS.map((link) => (
          <Link key={link.href} href={link.href} className={HEADER_PILL}>
            {link.label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-1.5 justify-self-end text-[15px]">
        {account}
        <SiteMenu>
          {SECTION_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={MENU_ROW}>
              {link.label}
            </Link>
          ))}
          {menuAccount}
        </SiteMenu>
      </div>
    </SiteHeaderBar>
  );
}
