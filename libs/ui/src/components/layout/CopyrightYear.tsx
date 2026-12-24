import { cacheLife } from 'next/cache';

/** The current year, cached so the footer stays in the prerendered shell (Cache Components forbids a bare `new Date()`). */
export default async function CopyrightYear() {
  'use cache';
  cacheLife('days');

  return <>{new Date().getFullYear()}</>;
}
