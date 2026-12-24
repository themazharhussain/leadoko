import { Geist, Geist_Mono } from 'next/font/google';

/** Body text, interface and the tight bold headlines. */
export const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
  display: 'swap',
});

/** Small uppercase labels, numbers, ids and anything that lines up in columns. */
export const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
});
