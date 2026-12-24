import ThemeProvider from '@leadoko/ui/components/providers/ThemeProvider';
import Toaster from '@leadoko/ui/components/ui/Toaster';
import { APP_URLS } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { atkinson, figtree, jetbrainsMono } from '@leadoko/ui/styles/fonts';
import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(APP_URLS.customer),
  title: { default: SITE.name, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  authors: [{ name: SITE.name, url: SITE.url }],
  creator: SITE.name,
  publisher: SITE.name,
  // The dashboards are private: nothing here is for search engines.
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // Light is the default whatever the phone's setting; Night is only ever chosen in the app.
  // (Following the phone here turned the browser bar near-black above a light page.)
  themeColor: '#fafbfc',
  colorScheme: 'light',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // next-themes writes data-mode before hydration, hence the warning suppression on <html> only.
    <html
      lang="en-GB"
      suppressHydrationWarning
      className={`${figtree.variable} ${atkinson.variable} ${jetbrainsMono.variable} h-full`}
    >
      {/* Extensions such as Grammarly add attributes to <body> before React loads; this ignores only those. */}
      <body className="min-h-dvh" suppressHydrationWarning>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
