import Link from 'next/link';
import type { ReactNode } from 'react';
import { ROUTES } from '../../constants/routes';
import { cn } from '../../utils/cn';
import Brand from '../ui/Brand';
import ModeToggle from '../ui/ModeToggle';
import Container from './Container';
import { HEADER_PILL } from './siteHeaderStyles';

type SiteHeaderProps = {
  /** "How it works", "Pricing" and "Questions", shown on the home page only. */
  showSectionLinks?: boolean;
  /** The right end: who is signed in, or the way to sign in. Passed in, as shared code knows nothing of accounts. */
  account: ReactNode;
};

const SECTION_LINKS = [
  { label: 'How it works', href: ROUTES.howItWorks },
  { label: 'Pricing', href: ROUTES.pricing },
  { label: 'Questions', href: ROUTES.faq },
] as const;

/** The same bar as the app: sticky, plain, pill links, a day/night switch and the one red button. */
export default function SiteHeader({ showSectionLinks = false, account }: SiteHeaderProps) {
  return (
    <header className="sticky top-[env(safe-area-inset-top)] z-30 border-line border-b bg-sky-top">
      <Container className="flex h-[68px] items-center justify-between gap-4">
        <Brand />

        <nav aria-label="Main" className="flex items-center gap-1.5 text-[15px]">
          {showSectionLinks
            ? SECTION_LINKS.map((link) => (
                <Link key={link.href} href={link.href} className={cn(HEADER_PILL, 'max-[860px]:hidden')}>
                  {link.label}
                </Link>
              ))
            : null}

          <span className="mx-1.5">
            <ModeToggle />
          </span>

          {account}
        </nav>
      </Container>
    </header>
  );
}
