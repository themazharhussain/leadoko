'use client';

import { useSyncExternalStore } from 'react';
import { type CurrencyCode, PLAN_TIERS, PRICING } from '../constants/pricing';

type PlanState = { currency: CurrencyCode; tierIndex: number };

/** Every visit starts here: pounds, 1,000 emails (£79). */
const DEFAULT_PLAN: PlanState = { currency: 'GBP', tierIndex: 0 };

// Shared in memory for this page view only, so the pricing section and the FAQ's
// "from £79" stay in step. Deliberately NOT saved in the browser: a reload starts
// at the default again.
let plan = DEFAULT_PLAN;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setPlan(next: Partial<PlanState>): void {
  plan = { ...plan, ...next };
  for (const listener of listeners) listener();
}

/** The plan a visitor picked on the pricing slider. Display only: the server decides the real plan and price. */
export function usePlanChoice() {
  const { currency, tierIndex } = useSyncExternalStore(
    subscribe,
    () => plan,
    () => DEFAULT_PLAN
  );
  const pricing = PRICING[currency];

  return {
    currency,
    setCurrency: (next: CurrencyCode) => setPlan({ currency: next }),
    tierIndex,
    setTierIndex: (index: number) => setPlan({ tierIndex: index }),
    emails: PLAN_TIERS[tierIndex],
    monthlyPrice: pricing.monthly[tierIndex],
    pricing,
  };
}
