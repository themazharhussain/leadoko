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
      className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 font-medium text-ink text-sm leading-none shadow-card hover:bg-hover"
    >
      {isDark ? <SunIcon className="size-[17px] stroke-[1.8]" /> : <MoonIcon className="size-[17px] stroke-[1.8]" />}
      <span className="max-[860px]:sr-only">{isDark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
