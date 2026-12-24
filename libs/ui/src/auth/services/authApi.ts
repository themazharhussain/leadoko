import { ROUTES } from '../../constants/routes';
import { apiRequest } from '../../utils/apiClient';
import type { SignInValues, SignUpValues } from '../schemas';

/**
 * Accounts have no password. The API emails a one-time link; opening it starts
 * a session in an HttpOnly cookie, so nothing auth-related is ever readable
 * from JavaScript. Signing up is the same link: the account is made the first
 * time it is opened. Both routes answer the same whether or not the email has
 * an account; the email itself tells the person which case they are in.
 * Without NEXT_PUBLIC_API_BASE_URL these resolve after a short pause, so the forms can be tried.
 */

/** Where the emailed link lands once opened. Absolute, because the API sends the browser there. */
const landing = (path: string) => new URL(path, window.location.origin).toString();

function sendLink(path: '/sign-in/link' | '/sign-up/link', body: Record<string, string>): Promise<void> {
  return apiRequest<void>(path, { method: 'POST', body });
}

/** Sign up: name and work email. The link opens the welcome state of Interested. */
export function createAccount(values: SignUpValues): Promise<void> {
  return sendLink('/sign-up/link', { ...values, callbackURL: landing(ROUTES.welcome) });
}

/** Sign in. Answers the same whether or not the email has an account. Staff are sent on to admin from Interested. */
export function requestSignInLink(values: SignInValues): Promise<void> {
  return sendLink('/sign-in/link', { email: values.email, callbackURL: landing(ROUTES.interested) });
}

export function signOut(): Promise<void> {
  return apiRequest<void>('/auth/sign-out', { method: 'POST', body: {} });
}
