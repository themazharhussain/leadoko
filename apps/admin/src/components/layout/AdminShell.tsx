'use client';

import SignOutButton from '@leadoko/ui/auth/components/SignOutButton';
import {
  BuildingIcon,
  EyeIcon,
  GearIcon,
  GlobeIcon,
  HomeIcon,
  type IconProps,
  KeyIcon,
  ListIcon,
  MailIcon,
  PulseIcon,
  SendIcon,
  SparkIcon,
  ToggleIcon,
} from '@leadoko/ui/components/icons';
import DashboardShell from '@leadoko/ui/components/layout/DashboardShell';
import WorkspaceSwitcher from '@leadoko/ui/components/layout/WorkspaceSwitcher';
import FooterLink from '@leadoko/ui/components/ui/FooterLink';
import PageMessage from '@leadoko/ui/components/ui/PageMessage';
import PageSpinner from '@leadoko/ui/components/ui/PageSpinner';
import SidebarNav, { NavBadge } from '@leadoko/ui/components/ui/SidebarNav';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import type { ComponentType, ReactNode } from 'react';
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
      switcher={
        <WorkspaceSwitcher name="Leadoko admin" detail="Staff only">
          <FooterLink href={ROUTES.interested}>Customer dashboard</FooterLink>
        </WorkspaceSwitcher>
      }
      width="wide"
      nav={(closeMenu) => <AdminNav onNavigate={closeMenu} />}
      account={{ name: me.user.name, detail: me.user.email }}
      footerLinks={<SignOutButton />}
    >
      {children}
    </DashboardShell>
  );
}

const PAGE_ICONS: Record<string, ComponentType<IconProps>> = {
  [ROUTES.admin]: HomeIcon,
  [ROUTES.adminAlerts]: PulseIcon,
  [ROUTES.adminWorkspaces]: BuildingIcon,
  [ROUTES.adminCampaigns]: SendIcon,
  [ROUTES.adminMailboxes]: MailIcon,
  [ROUTES.adminDomains]: GlobeIcon,
  [ROUTES.adminJobs]: ListIcon,
  [ROUTES.adminSwitches]: ToggleIcon,
  [ROUTES.adminCredits]: SparkIcon,
  [ROUTES.adminAuditLog]: EyeIcon,
  [ROUTES.adminSuperAdmins]: KeyIcon,
};

/** One sidebar section per group, one link per page, each with the count of what needs a look. */
function AdminNav({ onNavigate }: { onNavigate: () => void }) {
  const counts = useAdminCounts();

  const sections = (Object.keys(ADMIN_GROUPS) as AdminGroupKey[]).map((key) => {
    const group: AdminGroup = ADMIN_GROUPS[key];
    return {
      title: group.label,
      items: group.pages.map((page) => {
        const count = counts.of(page.count);
        return {
          href: page.href,
          label: page.label,
          icon: PAGE_ICONS[page.href] ?? GearIcon,
          exact: page.href === ROUTES.admin,
          badge: count ? (
            <NavBadge tone="attention" meaning="need a look">
              {formatNumber(count)}
            </NavBadge>
          ) : undefined,
        };
      }),
    };
  });

  return <SidebarNav label="Admin" sections={sections} onNavigate={onNavigate} />;
}
