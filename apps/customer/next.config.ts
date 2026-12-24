import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV === 'development';

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
const apiOrigin = apiBaseUrl ? new URL(apiBaseUrl).origin : '';

/**
 * Content Security Policy.
 *
 * Why no nonce: Cache Components (on below) prerenders a static shell, and a
 * per-request nonce cannot be baked into a prerendered page (see
 * node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 * So scripts are limited to our own origin, and inline scripts are allowed only
 * because Next.js and next-themes emit small bootstrap scripts.
 *
 * Every third party we add must be named here, or the browser blocks it.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ''}`,
  // 'self' lets the home page embed the live app preview.
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // 'self' (not 'none'): the home page embeds the app preview in an iframe.
  "frame-ancestors 'self'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    // Microphone: the "speak instead of typing" button on our own pages.
    value: 'camera=(), microphone=(self), geolocation=(), payment=()',
  },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

console.log(`🪁 [leadoko customer] API → ${apiBaseUrl || '(not set, services use example data)'}`);

const nextConfig: NextConfig = {
  // Tells the shared kit (libs/ui) which app it runs in, so links to the other apps become full URLs.
  env: { NEXT_PUBLIC_LEADOKO_APP: 'customer' },
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },

  // Old and external paths that must keep working. Query strings pass through (the Microsoft
  // connect result lands on /settings/mailboxes?connected=…, set by the API's RESULT_PATH).
  async redirects() {
    return [
      { source: '/inbox', destination: '/interested', permanent: false },
      { source: '/mailboxes', destination: '/settings/accounts', permanent: false },
      { source: '/mailboxes/domains', destination: '/settings/websites', permanent: false },
      { source: '/settings/mailboxes', destination: '/settings/accounts', permanent: false },
      // Sign-in links and bookmarks from before the page moved to /login (the ?error= of a failed link included).
      { source: '/signin', destination: '/login', permanent: false },
    ];
  },

  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
