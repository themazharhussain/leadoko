import NotFoundPage from '@leadoko/ui/components/layout/NotFoundPage';
import type { Metadata } from 'next';

// Next.js returns HTTP 404 and adds its own noindex tag; this one overrides the site-wide
// "index, follow" from the root layout, so the two tags agree.
export const metadata: Metadata = { title: 'Page not found', robots: { index: false, follow: true } };

export default NotFoundPage;
