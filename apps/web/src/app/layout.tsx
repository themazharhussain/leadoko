import ThemeProvider from '@leadoko/ui/components/providers/ThemeProvider';
import Toaster from '@leadoko/ui/components/ui/Toaster';
import { SITE } from '@leadoko/ui/constants/site';
import { atkinson, figtree, jetbrainsMono } from '@leadoko/ui/styles/fonts';
import { BASE_OPEN_GRAPH, SHARE_IMAGE } from '@leadoko/ui/utils/seo';
import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  // Public pages read "Sign in | Leadoko"; the home page sets its own full title.
  title: { default: SITE.name, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: [...SITE.keywords],
  authors: [{ name: SITE.name, url: SITE.url }],
  creator: SITE.name,
  publisher: SITE.name,
  category: 'business',
  // No canonical here: each public page sets its own (see utils/seo.ts), so none inherits the home page's.
  openGraph: { ...BASE_OPEN_GRAPH, title: SITE.name, description: SITE.description },
  twitter: { card: 'summary_large_image', title: SITE.name, description: SITE.description, images: [SHARE_IMAGE.url] },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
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
