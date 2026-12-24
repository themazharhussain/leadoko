import { Atkinson_Hyperlegible_Next, Figtree, JetBrains_Mono } from 'next/font/google';

/** Headings, the logo and big numbers. */
export const figtree = Figtree({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-figtree',
  display: 'swap',
});

/** Body face: chosen for legibility, the app is for people who aren't marketers. */
export const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ['latin'],
  variable: '--font-atkinson',
  display: 'swap',
  // Next.js has no size-matching data for this newer font, so it can't build an
  // adjusted fallback (and warns on every compile). Use plain system fonts instead.
  adjustFontFallback: false,
  fallback: ['Segoe UI', 'system-ui', 'sans-serif'],
});

/** Numbers, labels and anything that lines up in columns. */
export const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains',
  display: 'swap',
});
