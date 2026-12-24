// The Better Auth routes Leadoko uses. Better Auth has dozens more (social sign-in, passwords, account deletion);
// every one not listed here answers 404, so a route a future version adds stays closed until we choose it.
// The docs page lists exactly these, so what it shows is what works. Sign-in links are requested through our own
// routes (sign-in-links.controller.ts), never Better Auth's, so only they decide who gets which email.
export const AUTH_BASE_PATH = '/api/v1/auth';

type AuthRoute = { method: 'GET' | 'POST'; path: string };

export const ALLOWED_AUTH_ROUTES: readonly AuthRoute[] = [
  { method: 'GET', path: '/magic-link/verify' },
  { method: 'GET', path: '/get-session' },
  { method: 'POST', path: '/sign-out' },
];

/** The route above a request is for, if any. The query string is ignored; the method must match. */
export function findAuthRoute(method: string, url: string): AuthRoute | undefined {
  const path = (url.split('?')[0] ?? '').replace(AUTH_BASE_PATH, '').replace(/\/+$/, '');
  return ALLOWED_AUTH_ROUTES.find((route) => route.method === method.toUpperCase() && route.path === path);
}

export function isAllowedAuthRoute(method: string, url: string): boolean {
  return findAuthRoute(method, url) !== undefined;
}
