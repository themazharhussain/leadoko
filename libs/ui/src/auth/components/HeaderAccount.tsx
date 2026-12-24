'use client';

import Link from 'next/link';
import { HEADER_PILL, MENU_ROW } from '../../components/layout/siteHeaderStyles';
import ButtonLink from '../../components/ui/ButtonLink';
import { ROUTES } from '../../constants/routes';
import { cn } from '../../utils/cn';
import { useSessionHint } from '../hooks/useSessionHint';
import { useSignedInHome } from '../hooks/useSignedInHome';

/** The right end of the site header: "Dashboard" for someone signed in, "Log in" and "Start free trial" for everyone else. */
export default function HeaderAccount() {
  const home = useSignedInHome();
  const hint = useSessionHint();

  // Signed in, or this browser was the last time we checked: "Dashboard" at once. The check running behind it
  // corrects the hint if the session has since ended.
  const dashboard = home.state === 'signed-in' ? home.home : home.state === 'checking' ? hint : null;
  if (dashboard) {
    return (
      <ButtonLink href={dashboard} variant="primary" size="sm" className="min-h-11 px-[18px]">
        Dashboard
      </ButtonLink>
    );
  }
  // While checking, the links are already in the page's HTML (search engines read them) but invisible, so a signed-in
  // visitor never sees "Sign in" flash before "Dashboard", and the header never jumps.
  return (
    <span className={cn('flex items-center gap-1.5', home.state === 'checking' && 'invisible')}>
      {/* On phones this one lives in the menu: see MenuSignIn. */}
      <Link href={ROUTES.signIn} className={cn(HEADER_PILL, 'max-[860px]:hidden')}>
        Log in
      </Link>
      <ButtonLink href={ROUTES.signUp} variant="primary" size="sm" className="min-h-11 px-[18px]">
        Start free trial
      </ButtonLink>
    </span>
  );
}

/** "Log in" inside the phone menu, gone for someone signed in: the bar has their "Dashboard" button. */
export function MenuSignIn() {
  const home = useSignedInHome();
  if (home.state === 'signed-in') return null;

  return (
    <Link href={ROUTES.signIn} className={MENU_ROW}>
      Log in
    </Link>
  );
}
