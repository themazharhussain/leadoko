'use client';

import { useTheme } from 'next-themes';
import { useHydrated } from '../../hooks/useHydrated';
import { MoonIcon, SunIcon } from '../icons';

/** Light / Dark pill. Says what it switches to. Neutral until hydrated so server and client agree. */
export default function ModeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useHydrated();
  const isDark = hydrated && resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex size-8 shrink-0 items-center justify-center gap-2 rounded-md border border-line bg-transparent text-muted leading-none hover:bg-hover hover:text-ink"
    >
      {isDark ? <SunIcon className="size-4 stroke-[1.8]" /> : <MoonIcon className="size-4 stroke-[1.8]" />}
      <span className="sr-only">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
