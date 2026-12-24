import { SITE, SOCIAL_LINKS } from '@leadoko/ui/constants/site';

/**
 * What the home page tells search engines: who we are, the site, and the
 * product, which is free.
 */
export function homeStructuredData(): Record<string, unknown> {
  const organisationId = `${SITE.url}/#organisation`;
  const socialProfiles = SOCIAL_LINKS.map((link) => link.href).filter((href) => href.startsWith('http'));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organisationId,
        name: SITE.name,
        url: SITE.url,
        logo: `${SITE.url}/icon.svg`,
        ...(socialProfiles.length ? { sameAs: socialProfiles } : {}),
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE.url}/#website`,
        name: SITE.name,
        url: SITE.url,
        inLanguage: 'en-US',
        publisher: { '@id': organisationId },
      },
      {
        '@type': 'SoftwareApplication',
        name: SITE.name,
        url: SITE.url,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web',
        description: SITE.description,
        publisher: { '@id': organisationId },
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD', url: SITE.url },
      },
    ],
  };
}
