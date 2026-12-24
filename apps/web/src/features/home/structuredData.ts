import { PLAN_TIERS, PRICING } from '@leadoko/ui/constants/pricing';
import { SITE, SOCIAL_LINKS } from '@leadoko/ui/constants/site';
import { formatNumber } from '@leadoko/ui/utils/format';

/**
 * What the home page tells search engines: who we are, the site, and the
 * product with its real plan prices, so results can show "from £79 a month".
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
        inLanguage: 'en-GB',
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
        offers: PLAN_TIERS.map((emails, index) => ({
          '@type': 'Offer',
          name: `${formatNumber(emails)} emails a month`,
          price: PRICING.GBP.monthly[index],
          priceCurrency: 'GBP',
          url: `${SITE.url}/#pricing`,
        })),
      },
    ],
  };
}
