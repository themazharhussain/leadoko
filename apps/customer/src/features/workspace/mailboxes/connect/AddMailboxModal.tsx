'use client';

import Modal from '@leadoko/ui/components/ui/Modal';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { workspaceKeys } from '../../data/queryKeys';
import BulkImport from './BulkImport';
import ConnectPick from './ConnectPick';
import { type ConnectView, PARENT_VIEW, VIEW_TITLE } from './connectViews';
import GmailAppPassword from './GmailAppPassword';
import GrantWizard from './GrantWizard';
import OutlookSignIn from './OutlookSignIn';
import ServerForm from './ServerForm';

export type AddMailboxStart = { view: ConnectView; grantId?: string };

/** "Add a mailbox": one window whose screens follow the choice made. */
export default function AddMailboxModal({ start, onClose }: { start?: AddMailboxStart; onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [view, setView] = useState<ConnectView>(start?.view ?? 'pick');

  const close = () => {
    // A bulk import or company connection may have added mailboxes in the background.
    void queryClient.invalidateQueries({ queryKey: workspaceKeys.mailboxes() });
    onClose();
  };

  const screen = () => {
    switch (view) {
      case 'pick':
      case 'google':
      case 'microsoft':
        return (
          <ConnectPick
            view={view}
            onGo={setView}
            onSeePlan={() => {
              close();
              router.push(ROUTES.emailAccountsPlan);
            }}
          />
        );
      case 'gmail':
        return <GmailAppPassword onDone={close} />;
      case 'outlook':
        return <OutlookSignIn />;
      case 'server':
        return <ServerForm onDone={close} />;
      case 'bulk':
        return <BulkImport onDone={close} />;
      default:
        return (
          <GrantWizard
            provider={view === 'grant_google' ? 'google' : 'microsoft'}
            grantId={start?.grantId}
            onDone={close}
          />
        );
    }
  };

  return (
    <Modal
      title={VIEW_TITLE[view]}
      onBack={view === 'pick' ? undefined : () => setView(PARENT_VIEW[view])}
      onClose={close}
    >
      {screen()}
    </Modal>
  );
}
