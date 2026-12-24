import { SITE } from '@leadoko/ui/constants/site';
import type { MetadataRoute } from 'next';

/** The public website: everything may be indexed. The dashboards are separate apps with their own robots.txt. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
