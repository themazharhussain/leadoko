'use client';

import Modal from '@leadoko/ui/components/ui/Modal';
import { useState } from 'react';
import GoogleAppPassword from './connect/GoogleAppPassword';
import GoogleWholeCompany from './connect/GoogleWholeCompany';
import MicrosoftSingle from './connect/MicrosoftSingle';
import MicrosoftWholeCompany from './connect/MicrosoftWholeCompany';
import SeedPick from './connect/SeedPick';
import { PARENT_VIEW, type SeedView, VIEW_TITLE } from './connect/seedViews';

// Connect Leadoko's own seed inboxes from the admin CRM (docs/admin.md, Seed accounts). One window whose screens
// follow the choice made, exactly like the customer add-mailbox flow. A super admin does this.

/** `resumeGrant` reopens the Microsoft whole-company pick after the admin returns from approval. */
export default function AddSeedsModal({ onClose, resumeGrant }: { onClose: () => void; resumeGrant?: string }) {
  const [view, setView] = useState<SeedView>(resumeGrant ? 'grant_microsoft' : 'pick');

  const screen = () => {
    switch (view) {
      case 'pick':
      case 'google':
      case 'microsoft':
        return <SeedPick view={view} onGo={setView} />;
      case 'gmail':
        return <GoogleAppPassword onDone={onClose} />;
      case 'outlook':
        return <MicrosoftSingle />;
      case 'grant_google':
        return <GoogleWholeCompany onDone={onClose} />;
      default:
        return <MicrosoftWholeCompany resumeGrantId={resumeGrant} onDone={onClose} />;
    }
  };

  return (
    <Modal
      title={VIEW_TITLE[view]}
      onBack={view === 'pick' || resumeGrant ? undefined : () => setView(PARENT_VIEW[view])}
      onClose={onClose}
    >
      {screen()}
    </Modal>
  );
}
