'use client';

import { useTheme } from 'next-themes';
import { useHydrated } from '../../hooks/useHydrated';
import { MoonIcon, SunIcon } from '../icons';

/** Day / Night pill. Says what it switches to. Neutral until hydrated so server and client agree. */
export default function ModeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const hydrated = useHydrated();
  const isDark = hydrated && resolvedTheme === 'dark';

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to day mode' : 'Switch to night mode'}
      className="inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-full border-[1.5px] border-line bg-transparent px-3 font-bold text-ink text-sm leading-none hover:bg-hover"
    >
      {isDark ? <SunIcon className="size-[17px] stroke-[1.8]" /> : <MoonIcon className="size-[17px] stroke-[1.8]" />}
      <span className="max-[860px]:sr-only">{isDark ? 'Day' : 'Night'}</span>
    </button>
  );
}
