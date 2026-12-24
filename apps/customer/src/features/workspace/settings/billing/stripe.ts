import { type Appearance, loadStripe, type Stripe } from '@stripe/stripe-js';

// Stripe's card box, made to look like our own inputs: our colours read from the page's tokens (so night mode
// matches too), our body font, our corners. The card digits still go only to Stripe.

const ATKINSON = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;700&display=swap';

let loading: Promise<Stripe | null> | null = null;

/** Stripe.js, loaded once per page, with the publishable key the API hands out. */
export function stripeFor(publishableKey: string): Promise<Stripe | null> {
  loading ??= loadStripe(publishableKey);
  return loading;
}

export const STRIPE_FONTS = [{ cssSrc: ATKINSON }];

/**
 * Opens the bank's check (3D Secure) for a charge that needs one, in Stripe's own window. Throws, in the bank's words,
 * when the customer does not pass it, so the action shows it as its error.
 */
export async function finishCardCheck(publishableKey: string | null, secret: string | undefined): Promise<void> {
  if (!secret) return;
  const stripe = publishableKey ? await stripeFor(publishableKey) : null;
  if (!stripe) throw new Error('Sorry, the bank check didn’t open. Try again.');
  const { error } = await stripe.handleNextAction({ clientSecret: secret });
  if (error) throw new Error(error.message ?? 'Sorry, your bank didn’t confirm it. Try again.');
}

function token(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function stripeAppearance(): Appearance {
  return {
    theme: 'stripe',
    variables: {
      colorPrimary: token('--red', '#E3262F'),
      colorBackground: token('--panel', '#FFFFFF'),
      colorText: token('--ink', '#0E1B2C'),
      colorTextSecondary: token('--muted', '#45566B'),
      colorDanger: token('--red-ink', '#C21A23'),
      fontFamily: '"Atkinson Hyperlegible Next", "Segoe UI", system-ui, sans-serif',
      fontSizeBase: '15px',
      borderRadius: '8px',
      spacingUnit: '4px',
    },
    rules: {
      '.Input': { border: `1px solid ${token('--line', '#D9E0E8')}`, boxShadow: 'none', padding: '12px' },
      '.Input:focus': { borderColor: token('--line-focus', '#2F74B5'), boxShadow: 'none' },
      '.Label': { fontWeight: '700', fontSize: '15px', marginBottom: '8px' },
    },
  };
}
