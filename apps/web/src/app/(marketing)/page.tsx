import JsonLd from '@leadoko/ui/components/seo/JsonLd';
import { SITE } from '@leadoko/ui/constants/site';
import { pageMetadata } from '@leadoko/ui/utils/seo';
import type { Metadata } from 'next';
import HomePage from '@/features/home/components/HomePage';
import { homeStructuredData } from '@/features/home/structuredData';

// Brand first on the home page ("Leadoko | …"); every other page is "Page | Leadoko".
const HOME_TITLE = `${SITE.name} | ${SITE.homeTitle}`;
const base = pageMetadata({ title: SITE.homeTitle, description: SITE.description, path: '/' });

export const metadata: Metadata = {
  ...base,
  title: { absolute: HOME_TITLE },
  openGraph: { ...base.openGraph, title: HOME_TITLE },
  twitter: { ...base.twitter, title: HOME_TITLE },
};

export default function Page() {
  return (
    <>
      <JsonLd data={homeStructuredData()} />
      <HomePage />
    </>
  );
}
