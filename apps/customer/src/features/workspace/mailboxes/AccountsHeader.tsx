'use client';

import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useState } from 'react';
import { useHelpCount } from '../shared/queries';
import ConnectResult from './ConnectResult';
import AddMailboxModal, { type AddMailboxStart } from './connect/AddMailboxModal';

/** The Email accounts page: "Add an email account", and tabs for the accounts and their website addresses. */
export default function AccountsHeader() {
  const help = useHelpCount();
  const [adding, setAdding] = useState<AddMailboxStart | null>(null);

  return (
    <>
      <PageTitle title="Email accounts">
        Link your own Google or Microsoft email accounts. We get them ready, keep them healthy and send your campaigns
        from them.
      </PageTitle>
      <Tabs
        label="Email accounts"
        items={[
          {
            href: ROUTES.emailAccounts,
            label: 'Email accounts',
            count: help.label ?? undefined,
            attention: true,
          },
          { href: ROUTES.emailAccountsPlan, label: 'Your plan' },
          { href: ROUTES.websites, label: 'Domains' },
        ]}
      />
      <ConnectResult onResume={setAdding} />
      {adding ? <AddMailboxModal start={adding} onClose={() => setAdding(null)} /> : null}
    </>
  );
}
