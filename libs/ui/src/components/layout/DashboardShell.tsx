'use client';

import { type ReactNode, useState } from 'react';
import { cn } from '../../utils/cn';
import Brand from '../ui/Brand';
import Button from '../ui/Button';
import ModeToggle from '../ui/ModeToggle';
import SidebarAccount from './SidebarAccount';
import TopBarCrumbs from './TopBarCrumbs';

type DashboardShellProps = {
  /** Where the logo goes: the dashboard's first page. */
  home: string;
  /** Beside the logo, e.g. a "Staff" tag. */
  brandTag?: ReactNode;
  /** Under the logo: a `WorkspaceSwitcher` saying where you are. */
  switcher?: ReactNode;
  /** Names the sidebar for screen readers. */
  label: string;
  /** The sidebar's links. Gets `closeMenu` so following a link closes the phone menu. */
  nav: (closeMenu: () => void) => ReactNode;
  /** Who is signed in, at the foot of the sidebar. */
  account: { name: string; detail: ReactNode };
  /** Small links under the account card: help, sign out. */
  footerLinks: ReactNode;
  /** A strip fixed across the top, e.g. the support view. */
  banner?: ReactNode;
  /** `narrow` reads best for customers; `wide` fits staff tables. */
  width: 'narrow' | 'wide';
  /** On phones: `tabs` keeps the few links in a bar across the top; `menu` slides a long list in from a button. */
  phone?: 'tabs' | 'menu';
  children: ReactNode;
};

/** Sidebar on the left; a slim top bar and one centred column on the right. On phones the sidebar becomes a bar across the top, or a menu. */
export default function DashboardShell({
  home,
  brandTag,
  switcher,
  label,
  nav,
  account,
  footerLinks,
  banner,
  width,
  phone = 'menu',
  children,
}: DashboardShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  const tabs = phone === 'tabs';

  return (
    <div
      data-dashboard
      className={cn(
        'min-h-dvh bg-canvas text-sm leading-[1.5]',
        banner ? '[--banner:44px] pt-[var(--banner)]' : '[--banner:0px]',
        // Where sticky table headers stop: under the banner and the top bar.
        'min-[761px]:[--sticky-top:calc(var(--banner)+48px)]',
        tabs
          ? 'max-[760px]:[--sticky-top:calc(var(--banner)+112px)]'
          : 'max-[760px]:[--sticky-top:calc(var(--banner)+60px)]'
      )}
    >
      {banner ? <div className="fixed inset-x-0 top-0 z-50 h-[var(--banner)]">{banner}</div> : null}

      <div className="min-[761px]:grid min-[761px]:grid-cols-[232px_minmax(0,1fr)]">
        {menuOpen && !tabs ? (
          <button
            type="button"
            aria-label="Close the menu"
            onClick={closeMenu}
            className="fixed inset-0 z-[44] cursor-default bg-scrim min-[761px]:hidden"
          />
        ) : null}

        <aside
          aria-label={label}
          className={cn(
            'flex flex-col gap-5 border-line bg-side px-3 pt-3.5 pb-[calc(12px+env(safe-area-inset-bottom))]',
            'min-[761px]:sticky min-[761px]:top-[var(--banner)] min-[761px]:h-[calc(100dvh-var(--banner))] min-[761px]:overflow-y-auto min-[761px]:border-r',
            tabs
              ? 'max-[760px]:sticky max-[760px]:top-[var(--banner)] max-[760px]:z-20 max-[760px]:gap-3 max-[760px]:border-b max-[760px]:px-4 max-[760px]:py-3'
              : cn(
                  'max-[760px]:fixed max-[760px]:top-[var(--banner)] max-[760px]:bottom-0 max-[760px]:left-0 max-[760px]:z-[45] max-[760px]:w-[min(260px,86vw)] max-[760px]:overflow-y-auto max-[760px]:border-r max-[760px]:transition-transform',
                  menuOpen ? 'max-[760px]:shadow-lift' : 'max-[760px]:-translate-x-[102%]'
                )
          )}
        >
          <div className="flex min-h-8 items-center justify-between gap-2.5 px-1.5 max-[760px]:px-0">
            <span className="inline-flex items-center gap-2.5">
              <Brand href={home} size="sm" />
              {brandTag}
            </span>
            {tabs ? (
              <span className="min-[761px]:hidden">
                <ModeToggle />
              </span>
            ) : null}
          </div>
          {switcher ? <div className={cn(tabs && 'max-[760px]:hidden')}>{switcher}</div> : null}
          {nav(closeMenu)}
          <div className={cn('mt-auto', tabs && 'max-[760px]:hidden')}>
            <SidebarAccount name={account.name} detail={account.detail} links={footerLinks} />
          </div>
        </aside>

        <div className="min-w-0">
          <div
            className={cn(
              'sticky top-[var(--banner)] z-20 flex min-h-12 items-center gap-3 border-line border-b bg-canvas/85 px-4 backdrop-blur min-[761px]:px-8',
              tabs && 'max-[760px]:hidden'
            )}
          >
            {tabs ? null : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen(true)}
                  className="min-[761px]:hidden"
                >
                  Menu
                </Button>
                <Brand href={home} size="sm" className="min-[761px]:hidden" />
              </>
            )}
            <TopBarCrumbs />
            <span className="max-[760px]:ml-auto">
              <ModeToggle />
            </span>
          </div>
          <main
            className={cn(
              'grid w-full min-w-0 content-start gap-5 px-8 pt-6 pb-[120px] max-[760px]:px-4 max-[760px]:pt-5',
              width === 'narrow' ? 'max-w-[1280px]' : 'max-w-[1600px]'
            )}
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
