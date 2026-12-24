'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import type { ReactNode } from 'react';

type ThemeProviderProps = {
  children: ReactNode;
  /** Pins one mode and hides the choice: the website is always dark. */
  forced?: 'light' | 'dark';
};

/**
 * Light / dark, stored as `lo_mode` and applied as `data-mode` on <html>
 * before first paint (no flash). Dark is the house default.
 */
export default function ThemeProvider({ children, forced }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="data-mode"
      storageKey="lo_mode"
      themes={['light', 'dark']}
      defaultTheme="dark"
      forcedTheme={forced}
      enableSystem={false}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
