'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Billing, getBilling } from '../../data/billingApi';
import { workspaceKeys } from '../../data/queryKeys';

// After a payment or a change, our records follow once Stripe's webhook has arrived and been handled, usually within
// a few seconds. This reads the plan again every 2 seconds until it shows the change, for up to half a minute.

const EVERY_MS = 2000;
const GIVE_UP_MS = 30_000;

export function useWaitForBilling() {
  const queryClient = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const cancelled = useRef(false);
  // Set on every mount, not only at first: React may mount, unmount and mount again (Strict Mode), and a flag left at
  // "cancelled" would skip the wait and leave the button spinning for ever.
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  const waitFor = useCallback(
    async (done: (billing: Billing) => boolean): Promise<boolean> => {
      setWaiting(true);
      const until = Date.now() + GIVE_UP_MS;
      try {
        while (!cancelled.current && Date.now() < until) {
          const billing = await getBilling();
          queryClient.setQueryData(workspaceKeys.billing(), billing);
          if (done(billing)) return true;
          await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
        }
        return false;
      } finally {
        if (!cancelled.current) setWaiting(false);
        await queryClient.invalidateQueries({ queryKey: workspaceKeys.credits() });
      }
    },
    [queryClient]
  );

  return { waiting, waitFor };
}
