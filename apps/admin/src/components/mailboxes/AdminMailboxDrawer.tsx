'use client';

import Drawer from '@leadoko/ui/components/ui/Drawer';
import FactList from '@leadoko/ui/components/ui/FactList';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { ROUTES } from '@leadoko/ui/constants/routes';
import Link from 'next/link';
import { useState } from 'react';
import Mono from '@/components/Mono';
import type { AdminMailbox } from '@/types/types';
import { AUTH, MAILBOX_KIND, MAILBOX_STATE, PROVIDER, tagProps } from '@/utils/words';
import AdminMailboxControls from './AdminMailboxControls';
import AdminMailboxNameBox from './AdminMailboxNameBox';
import AdminMailboxNumbers from './AdminMailboxNumbers';
import AdminSignatureSection from './AdminSignatureSection';

/**
 * One inbox in the admin CRM, the same panel a customer sees for their own: real numbers, the name people see and the
 * signature (editable for a customer inbox), plus the admin-only facts (workspace, provider and id) and the pause and
 * remove controls.
 */
export default function AdminMailboxDrawer({ mailbox, onClose }: { mailbox: AdminMailbox; onClose: () => void }) {
  const [name, setName] = useState(mailbox.displayName);

  return (
    <Drawer title={mailbox.address} subtitle={mailbox.workspaceName} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-3">
        <StatusTag {...tagProps(MAILBOX_STATE[mailbox.displayStatus])} />
        <Link href={ROUTES.adminMailbox(mailbox.id)}>Open the last 30 days</Link>
      </div>

      <FactList
        variant="plain"
        facts={[
          { term: 'Kind', detail: MAILBOX_KIND[mailbox.kind] },
          { term: 'Provider', detail: `${PROVIDER[mailbox.provider]} · ${AUTH[mailbox.auth]}` },
          ...(mailbox.healthReason ? [{ term: 'Sending held back', detail: mailbox.healthReason }] : []),
          {
            term: 'Workspace',
            detail: <Link href={ROUTES.adminMailboxesFor(mailbox.workspaceId)}>{mailbox.workspaceName}</Link>,
          },
          { term: 'Mailbox id', detail: <Mono>{mailbox.id}</Mono> },
        ]}
      />

      <AdminMailboxNumbers mailboxId={mailbox.id} />
      <AdminMailboxNameBox mailboxId={mailbox.id} name={name} onSaved={setName} />
      <AdminSignatureSection mailboxId={mailbox.id} hasName={Boolean(name)} />

      <AdminMailboxControls mailbox={mailbox} onRemoved={onClose} />
    </Drawer>
  );
}
