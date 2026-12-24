'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ComponentType, type ReactNode, Suspense } from 'react';
import { cn } from '../../utils/cn';
import type { IconProps } from '../icons';

export type NavItem = {
  href: string;
  label: string;
  icon?: ComponentType<IconProps>;
  /** A small count on the right, e.g. people waiting for a reply. */
  badge?: ReactNode;
  /** Current only on this exact path (an overview whose path starts every other). */
  exact?: boolean;
  /** Other paths under which this item is current too (a group of pages). */
  activeFor?: readonly string[];
};

export type NavSection = { title?: string; items: readonly NavItem[] };

type SidebarNavProps = {
  sections: readonly NavSection[];
  label: string;
  /** Called after a link is followed, so the phone menu can close. */
  onNavigate?: () => void;
  /** `tabs`: on phones the items sit in one row across the top (DashboardShell `phone="tabs"`). */
  phone?: 'tabs' | 'menu';
};

/** The dashboard's places, one per line with an icon. Generic: each dashboard passes its own items. */
export default function SidebarNav(props: SidebarNavProps) {
  return (
    <Suspense fallback={<NavList {...props} pathname={null} />}>
      <CurrentNavList {...props} />
    </Suspense>
  );
}

function CurrentNavList(props: SidebarNavProps) {
  return <NavList {...props} pathname={usePathname()} />;
}

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

function isCurrent(item: NavItem, pathname: string | null): boolean {
  if (pathname === null) return false;
  if (item.activeFor?.some((href) => under(pathname, href))) return true;
  return item.exact ? pathname === item.href : under(pathname, item.href);
}

function NavList({
  sections,
  label,
  onNavigate,
  phone = 'menu',
  pathname,
}: SidebarNavProps & { pathname: string | null }) {
  return (
    <nav aria-label={label} className={cn('grid gap-0.5', phone === 'tabs' && 'max-[760px]:flex max-[760px]:gap-0.5')}>
      {sections.map((section, index) => (
        <div
          key={section.title ?? index}
          className={cn('grid gap-0.5', phone === 'tabs' && 'max-[760px]:flex max-[760px]:flex-1 max-[760px]:gap-0.5')}
        >
          {section.title ? (
            <span
              className={cn(
                'eyebrow px-2.5 pt-4 pb-1 text-[10.5px] text-muted',
                phone === 'tabs' && 'max-[760px]:hidden'
              )}
            >
              {section.title}
            </span>
          ) : null}
          {section.items.map((item) => {
            const current = isCurrent(item, pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'relative flex min-h-8 items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 font-medium text-[13px] no-underline transition-colors',
                  current
                    ? 'bg-brand-soft text-ink before:absolute before:top-1.5 before:bottom-1.5 before:-left-0.5 before:w-0.5 before:rounded-full before:bg-brand max-[760px]:before:hidden'
                    : 'text-muted hover:bg-hover hover:text-ink',
                  phone === 'tabs' &&
                    'max-[760px]:min-h-9 max-[760px]:flex-auto max-[760px]:justify-center max-[760px]:gap-[5px] max-[760px]:px-2 max-[760px]:text-[13px]'
                )}
              >
                {Icon ? (
                  <Icon
                    className={cn(
                      'size-4 stroke-[1.8]',
                      current ? 'text-brand-strong' : 'text-muted',
                      phone === 'tabs' && 'max-[760px]:hidden'
                    )}
                  />
                ) : null}
                {item.label}
                {item.badge ? (
                  <span className={cn('ml-auto', phone === 'tabs' && 'max-[760px]:ml-0')}>{item.badge}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

type NavBadgeProps = {
  /** `hot` (brand violet) for good news, `attention` (amber) for something to fix. */
  tone: 'hot' | 'attention';
  /** Said after the number by screen readers: "want to talk". */
  meaning: string;
  children: ReactNode;
};

/** The count beside a sidebar item. */
export function NavBadge({ tone, meaning, children }: NavBadgeProps) {
  return (
    <span
      className={cn(
        'inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 font-medium font-mono text-[11px] tabular-nums',
        tone === 'hot' ? 'bg-brand text-white' : 'border border-warn/30 bg-warn-soft text-warn-ink'
      )}
    >
      {children}
      <span className="sr-only"> {meaning}</span>
    </span>
  );
}
