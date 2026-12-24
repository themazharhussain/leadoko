import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/** False during the server render and the first client render, true after. Gate anything that reads browser-only state. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
