import { useSyncExternalStore } from 'react';

// "This browser is signed in, and its dashboard is here" (/interested, or /admin for staff), so pages anyone can open
// show "Dashboard" at once instead of after the session check. Only a hint: it holds no secret, every page that
// matters checks the real session, and a check that finds none clears it.

const KEY = 'lo_home';
const SAME_TAB_EVENT = 'lo-home-change';

export function saveSessionHint(home: string): void {
  if (readHint() === home) return;
  write(() => window.localStorage.setItem(KEY, home));
}

export function clearSessionHint(): void {
  if (readHint() === null) return;
  write(() => window.localStorage.removeItem(KEY));
}

/** The dashboard this browser was last signed in to, or null. Always null on the server and the first render. */
export function useSessionHint(): string | null {
  return useSyncExternalStore(subscribe, readHint, () => null);
}

function readHint(): string | null {
  try {
    const home = window.localStorage.getItem(KEY);
    // Only ever a path on this site, so a tampered value can never send anyone elsewhere.
    return home?.startsWith('/') && !home.startsWith('//') ? home : null;
  } catch {
    // Storage blocked (private mode, browser settings): no hint, the normal check still works.
    return null;
  }
}

function write(change: () => void): void {
  try {
    change();
    window.dispatchEvent(new Event(SAME_TAB_EVENT));
  } catch {
    // Storage blocked: nothing to remember, nothing breaks.
  }
}

// Other tabs signing in or out arrive as "storage" events; this tab's own changes as our event.
function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(SAME_TAB_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(SAME_TAB_EVENT, onChange);
  };
}
