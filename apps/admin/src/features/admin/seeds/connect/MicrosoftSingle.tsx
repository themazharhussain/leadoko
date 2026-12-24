'use client';

import { MicrosoftLogo } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import FormError from '@leadoko/ui/components/ui/FormError';
import { errorMessage } from '@leadoko/ui/utils/apiClient';
import { useState } from 'react';
import { startSeedMicrosoft } from '../../data/adminApi';
import { TickList } from './connectBits';

const FACTS = [
  'The seed only receives, opens, replies and rescues from spam for warm-up',
  'We never see its password',
  'You can disconnect it any time',
];

/** "Sign in with Microsoft" for one seed inbox. A Microsoft window opens; it returns here once connected. */
export default function MicrosoftSingle() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const go = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { url } = await startSeedMicrosoft();
      window.location.assign(url);
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t open Microsoft sign-in.'));
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-[18px]">
      <div className="flex items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[10px] border border-line">
          <MicrosoftLogo />
        </span>
        <div>
          <b className="block text-[17px]">Sign in with the seed’s Microsoft account</b>
          <span className="text-[15px] text-muted">
            A Microsoft window opens. Press <b className="text-ink">Accept</b> and you’re done.
          </span>
        </div>
      </div>
      <TickList items={FACTS} />
      <FormError message={error} />
      <Button loading={busy} onClick={go} className="w-full">
        Sign in with Microsoft
      </Button>
    </div>
  );
}
