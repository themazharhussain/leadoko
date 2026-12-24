import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import type { MetadataRoute } from 'next';

/** Every public page we want found. Sign in and sign up live in the customer app, which is noindex. */
const PAGES: { path: string; priority: number; changeFrequency: 'weekly' | 'monthly' | 'yearly' }[] = [
  { path: ROUTES.home, priority: 1, changeFrequency: 'weekly' },
  { path: ROUTES.terms, priority: 0.3, changeFrequency: 'yearly' },
  { path: ROUTES.privacy, priority: 0.3, changeFrequency: 'yearly' },
  { path: ROUTES.refunds, priority: 0.3, changeFrequency: 'yearly' },
  { path: ROUTES.cookies, priority: 0.3, changeFrequency: 'yearly' },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((page) => ({
    url: `${SITE.url}${page.path === '/' ? '' : page.path}`,
    lastModified: SITE.contentUpdated,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
