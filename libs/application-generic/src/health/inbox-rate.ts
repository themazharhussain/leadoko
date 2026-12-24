import { BRAKE_MIN_SAMPLE } from '../warmup/shared/pattern-limits.js';
import { RECEIVING_PROVIDERS, type ReceivingProvider } from './receiving-provider.js';

// The inbox rate by receiving provider from the day rows (docs/warmup-patterns.md, Health). Tabs count as
// inbox, the rate is of what was delivered (inbox, tab, spam; mail that never arrived is not a provider's verdict), and
// no rate is shown under 20 deliveries.

export type PlacementCounts = { inbox: number; tab: number; spam: number; missing?: number };
export type PlacementsByProvider = Partial<Record<ReceivingProvider, Partial<PlacementCounts>>>;

/** Adds up several days' counts per provider and gives each provider's inbox rate, or leaves it out under the floor. */
export function inboxRateByProvider(days: PlacementsByProvider[]): Partial<Record<ReceivingProvider, number>> {
  const rates: Partial<Record<ReceivingProvider, number>> = {};
  for (const provider of RECEIVING_PROVIDERS) {
    let inbox = 0;
    let delivered = 0;
    for (const day of days) {
      const counts = day[provider];
      if (!counts) continue;
      inbox += (counts.inbox ?? 0) + (counts.tab ?? 0);
      delivered += (counts.inbox ?? 0) + (counts.tab ?? 0) + (counts.spam ?? 0);
    }
    if (delivered >= BRAKE_MIN_SAMPLE) rates[provider] = inbox / delivered;
  }
  return rates;
}
