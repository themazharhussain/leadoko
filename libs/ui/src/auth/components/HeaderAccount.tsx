'use client';

import Link from 'next/link';
import { HEADER_PILL } from '../../components/layout/siteHeaderStyles';
import QueryProvider from '../../components/providers/QueryProvider';
import ButtonLink from '../../components/ui/ButtonLink';
import { ROUTES } from '../../constants/routes';
import { cn } from '../../utils/cn';
import { useSessionHint } from '../hooks/useSessionHint';
import { useSignedInHome } from '../hooks/useSignedInHome';

/** The right end of the site header: "Dashboard" for someone signed in, "Sign in" and "Start free" for everyone else. */
export default function HeaderAccount() {
  return (
    <QueryProvider>
      <AccountLinks />
    </QueryProvider>
  );
}

function AccountLinks() {
  const home = useSignedInHome();
  const hint = useSessionHint();

  // Signed in, or this browser was the last time we checked: "Dashboard" at once. The check running behind it
  // corrects the hint if the session has since ended.
  const dashboard = home.state === 'signed-in' ? home.home : home.state === 'checking' ? hint : null;
  if (dashboard) {
    return (
      <ButtonLink href={dashboard} size="sm" className="px-4">
        Dashboard
      </ButtonLink>
    );
  }
  // While checking, the links are already in the page's HTML (search engines read them) but invisible, so a signed-in
  // visitor never sees "Sign in" flash before "Dashboard", and the header never jumps.
  return (
    <span className={cn('flex items-center gap-1.5', home.state === 'checking' && 'invisible')}>
      <Link href={ROUTES.signIn} className={HEADER_PILL}>
        Sign in
      </Link>
      <ButtonLink href={ROUTES.signUp} size="sm" className="px-4">
        Start free
      </ButtonLink>
    </span>
  );
}
