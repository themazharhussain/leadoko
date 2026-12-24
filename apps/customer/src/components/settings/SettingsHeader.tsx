'use client';

import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';

/** Settings has three tabs; email accounts have their own page in the menu. */
export default function SettingsHeader() {
  return (
    <>
      <PageTitle title="Settings">Your API keys, team and business details.</PageTitle>
      <Tabs
        label="Settings"
        items={[
          { href: ROUTES.apiKeys, label: 'API keys' },
          { href: ROUTES.team, label: 'Your team' },
          { href: ROUTES.business, label: 'Your business' },
        ]}
      />
    </>
  );
}
