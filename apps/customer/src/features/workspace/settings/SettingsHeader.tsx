'use client';

import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';

/** Settings has four tabs; email accounts have their own page in the menu. */
export default function SettingsHeader() {
  return (
    <>
      <PageTitle title="Settings">Your subscription, invoices, team and business details.</PageTitle>
      <Tabs
        label="Settings"
        items={[
          { href: ROUTES.settings, label: 'Your subscription' },
          { href: ROUTES.invoices, label: 'Invoices' },
          { href: ROUTES.team, label: 'Your team' },
          { href: ROUTES.business, label: 'Your business' },
        ]}
      />
    </>
  );
}
