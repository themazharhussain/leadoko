'use client';

import SignOutButton from '@leadoko/ui/auth/components/SignOutButton';
import { BuildingIcon, GearIcon, HomeIcon, SendIcon } from '@leadoko/ui/components/icons';
import DashboardShell from '@leadoko/ui/components/layout/DashboardShell';
import PageMessage from '@leadoko/ui/components/ui/PageMessage';
import PageSpinner from '@leadoko/ui/components/ui/PageSpinner';
import SidebarNav, { NavBadge } from '@leadoko/ui/components/ui/SidebarNav';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import type { ReactNode } from 'react';
import { useAdminCounts } from '@/hooks/useAdminCounts';
import { useAdminSession } from '@/hooks/useAdminSession';
import { ADMIN_GROUPS, type AdminGroup, type AdminGroupKey } from './adminGroups';

/** The admin dashboard, Leadoko staff only: wide tables, sections in the sidebar. */
export default function AdminShell({ children }: { children: ReactNode }) {
  const { me, error } = useAdminSession();

  if (error) return <PageMessage title="We couldn’t open admin">{error.message}</PageMessage>;
  if (!me) return <PageSpinner label="Opening your dashboard" />;

  return (
    <DashboardShell
      home={ROUTES.admin}
      brandTag={
        <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand-strong text-xs leading-[1.4]">
          Admin
        </span>
      }
      label="Leadoko admin"
      width="wide"
      nav={(closeMenu) => <AdminNav onNavigate={closeMenu} />}
      account={{ name: me.user.name, detail: 'Super admin' }}
      footerLinks={<SignOutButton />}
    >
      {children}
    </DashboardShell>
  );
}

const GROUP_ICONS = { today: HomeIcon, customers: BuildingIcon, sending: SendIcon, system: GearIcon } as const;

/** Four places, each opening its first page and staying current on all of its pages. */
function AdminNav({ onNavigate }: { onNavigate: () => void }) {
  const counts = useAdminCounts();

  const items = (Object.keys(ADMIN_GROUPS) as AdminGroupKey[]).map((key) => {
    const group: AdminGroup = ADMIN_GROUPS[key];
    const [first, ...rest] = group.pages.map((page) => page.href);
    const count = counts.group(group);
    return {
      href: first,
      label: group.label,
      icon: GROUP_ICONS[key],
      exact: key === 'today',
      activeFor: rest,
      badge: count ? (
        <NavBadge tone="attention" meaning="need a look">
          {formatNumber(count)}
        </NavBadge>
      ) : undefined,
    };
  });

  return <SidebarNav label="Admin" sections={[{ items }]} onNavigate={onNavigate} />;
}
