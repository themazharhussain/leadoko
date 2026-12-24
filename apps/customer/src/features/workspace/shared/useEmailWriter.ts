'use client';

import { errorMessage } from '@leadoko/ui/utils/apiClient';
import { showToast } from '@leadoko/ui/utils/toast';
import { useState } from 'react';
import type { EmailSuggestion } from '../data/types';
import { suggestEmail } from '../data/writingApi';

/**
 * "Write it for me": each press asks for the next version, so pressing again always gives something different.
 * What the email should say travels inside `who`: the writing route has no field of its own for it yet.
 */
export function useEmailWriter(who: string, apply: (suggestion: EmailSuggestion) => void) {
  const [variant, setVariant] = useState(0);
  const [busy, setBusy] = useState(false);

  const write = async (ask: string): Promise<boolean> => {
    setBusy(true);
    try {
      apply(
        await suggestEmail({
          who: ask ? `${who}\n\nWhat the email should say: ${ask}` : who,
          tone: 'friendly',
          variant,
        })
      );
      setVariant((current) => current + 1);
      showToast('Written for you. Change anything you like.', 'success');
      return true;
    } catch (error) {
      showToast(errorMessage(error, 'We couldn’t write one just now. Please try again.'), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { busy, write };
}
