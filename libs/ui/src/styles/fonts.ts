import { Fraunces, Geist, Geist_Mono } from 'next/font/google';

/** Display headlines on the website. Its italic is the one accent word in a big headline. */
export const fraunces = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz'],
  variable: '--font-fraunces',
  display: 'swap',
});

/** Body text and interface. */
export const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
  display: 'swap',
});

/** Numbers, labels and anything that lines up in columns. */
export const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
});
