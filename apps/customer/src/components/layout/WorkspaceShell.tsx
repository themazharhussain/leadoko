'use client';

import SignOutButton from '@leadoko/ui/auth/components/SignOutButton';
import { isStaff } from '@leadoko/ui/auth/services/meApi';
import { GearIcon, InboxIcon, ListIcon, MailIcon, SendIcon } from '@leadoko/ui/components/icons';
import DashboardShell from '@leadoko/ui/components/layout/DashboardShell';
import WorkspaceSwitcher from '@leadoko/ui/components/layout/WorkspaceSwitcher';
import FooterLink from '@leadoko/ui/components/ui/FooterLink';
import Notice from '@leadoko/ui/components/ui/Notice';
import PageMessage from '@leadoko/ui/components/ui/PageMessage';
import PageSpinner from '@leadoko/ui/components/ui/PageSpinner';
import SidebarNav, { NavBadge } from '@leadoko/ui/components/ui/SidebarNav';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import type { ReactNode } from 'react';
import { useHelpCount, useTalkCount } from '@/api/queries';
import { useWorkspaceSession } from '@/hooks/useWorkspaceSession';
import SupportBanner from './SupportBanner';

/** The customer dashboard: four places in the sidebar, one readable column. */
export default function WorkspaceShell({ children }: { children: ReactNode }) {
  const { me, workspace, error } = useWorkspaceSession();

  if (error) return <PageMessage title="We couldn’t open your dashboard">{error.message}</PageMessage>;
  if (!me) return <PageSpinner label="Opening your dashboard" />;
  if (!workspace) {
    return (
      <PageMessage title="You’re not part of a workspace" action={<SignOutButton />}>
        Ask whoever invited you to add you again, or sign up for your own.
      </PageMessage>
    );
  }

  return (
    <DashboardShell
      home={ROUTES.interested}
      label={SITE.name}
      width="wide"
      phone="tabs"
      switcher={
        <WorkspaceSwitcher name={workspace.name} detail={me.supportSession ? 'Viewing as admin' : 'Customer workspace'}>
          <FooterLink href={ROUTES.team}>Your team</FooterLink>
          <FooterLink href={ROUTES.business}>Your business</FooterLink>
          <FooterLink href={ROUTES.invoices}>Invoices</FooterLink>
        </WorkspaceSwitcher>
      }
      nav={(closeMenu) => <WorkspaceNav onNavigate={closeMenu} />}
      // Viewing a customer as admin: their workspace, not the admin's name, and no sign out (Back to admin ends it).
      account={
        me.supportSession
          ? { name: me.supportSession.workspaceName, detail: 'Viewing as admin' }
          : { name: me.user.name, detail: me.user.email }
      }
      footerLinks={
        me.supportSession ? null : (
          <>
            {/* Staff who also have a workspace of their own get a way back to admin. */}
            {isStaff(me) ? <FooterLink href={ROUTES.admin}>Admin</FooterLink> : null}
            <SignOutButton />
          </>
        )
      }
    >
      {me.supportSession ? <SupportBanner session={me.supportSession} /> : null}
      {/* Paused by Leadoko staff (admin, Pause this customer): every page says why nothing is going out. */}
      {workspace.paused ? (
        <Notice tone="attention">
          <b>Paused by Leadoko.</b> Nothing is being sent from your account right now. We’ll be in touch.
        </Notice>
      ) : null}
      {children}
    </DashboardShell>
  );
}

function WorkspaceNav({ onNavigate }: { onNavigate: () => void }) {
  const talk = useTalkCount();
  const help = useHelpCount();

  const outreach = [
    {
      href: ROUTES.interested,
      label: 'Interested',
      icon: InboxIcon,
      badge: talk.label ? (
        <NavBadge tone="hot" meaning="new">
          {talk.label}
        </NavBadge>
      ) : undefined,
    },
    { href: ROUTES.campaigns, label: 'Campaigns', icon: SendIcon },
    { href: ROUTES.contacts, label: 'Contacts', icon: ListIcon },
  ];

  const sending = [
    {
      href: ROUTES.emailAccounts,
      label: 'Email accounts',
      icon: MailIcon,
      badge: help.label ? (
        <NavBadge
          tone="attention"
          meaning={help.count === 1 ? 'email account needs your help' : 'email accounts need your help'}
        >
          {help.label}
        </NavBadge>
      ) : undefined,
    },
  ];

  const account = [{ href: ROUTES.settings, label: 'Settings', icon: GearIcon }];

  return (
    <SidebarNav
      label="Main"
      phone="tabs"
      sections={[
        { title: 'Outreach', items: outreach },
        { title: 'Sending', items: sending },
        { title: 'Account', items: account },
      ]}
      onNavigate={onNavigate}
    />
  );
}
