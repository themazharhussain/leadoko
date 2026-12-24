'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Modal from '@leadoko/ui/components/ui/Modal';
import { showToast } from '@leadoko/ui/utils/toast';
import { useCallback, useState } from 'react';
import { type Billing, startCardChange } from '@/api/billingApi';
import SettingsSection from '@/components/settings/SettingsSection';
import SecureCardForm from './SecureCardForm';
import { useWaitForBilling } from './useWaitForBilling';

/** The card every payment uses, and changing it through our popup with Stripe's card box inside. */
export default function CardSection({ billing, canChange }: { billing: Billing; canChange: boolean }) {
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const { waitFor } = useWaitForBilling();
  const startSession = useCallback(() => startCardChange(), []);
  const card = billing.card;

  // Save card keeps loading until the new card shows; then the window closes.
  const saved = async () => {
    const shown = await waitFor((next) => next.card?.last4 !== card?.last4 || next.card?.expYear !== card?.expYear);
    setChanging(false);
    showToast(shown ? 'New card saved.' : 'New card saved. It will show in a moment.', 'success');
  };

  return (
    <SettingsSection title="Payment card">
      <div className="flex flex-wrap items-center gap-3">
        <span>
          {card ? (
            <>
              <b>{card.brand}</b> ending {card.last4}, expires {String(card.expMonth).padStart(2, '0')}/{card.expYear}
            </>
          ) : (
            'No card yet. You add one when you choose a subscription.'
          )}
        </span>
        {card && canChange ? (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setChanging(true)}>
            Change card
          </Button>
        ) : null}
      </div>
      {changing && billing.publishableKey ? (
        <Modal title="Change card" onClose={() => setChanging(false)} locked={saving}>
          <SecureCardForm
            publishableKey={billing.publishableKey}
            startSession={startSession}
            mode="card"
            submitLabel="Save card"
            busyLabel="Saving…"
            onBusyChange={setSaving}
            onDone={saved}
          />
        </Modal>
      ) : null}
    </SettingsSection>
  );
}
