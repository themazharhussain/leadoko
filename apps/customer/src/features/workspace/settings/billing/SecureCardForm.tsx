'use client';

import Button from '@leadoko/ui/components/ui/Button';
import FormError from '@leadoko/ui/components/ui/FormError';
import Skeleton from '@leadoko/ui/components/ui/Skeleton';
import { PLUS_VAT } from '@leadoko/ui/constants/pricing';
import { useFormState } from '@leadoko/ui/hooks/useFormState';
import { cn } from '@leadoko/ui/utils/cn';
import type { StripeCheckoutLoadActionsSuccess, StripeCheckoutSession } from '@stripe/stripe-js';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { CardSession, SavedBillingAddress } from '../../data/billingApi';
import BillingAddressFields from './BillingAddressFields';
import { type BillingAddress, billingAddressSchema, EMPTY_ADDRESS, postcodeFor } from './billingAddress';
import { STRIPE_FONTS, stripeAppearance, stripeFor } from './stripe';

// Our own payment form around Stripe's secure card box (docs/billing.md): the card box is Stripe's, styled to match;
// the name and address are our own inputs, handed to Stripe on Pay; the button carries the total. Card details never
// pass through our servers. Our skeleton shows at once and stays until the card box is drawn.

// How long Stripe's box must keep one height before it is shown.
const SETTLE_MS = 200;
// Stripe's card box once drawn (card number, then expiry and code), kept free while it loads.
const CARD_BOX_HEIGHT = 150;

type SecureCardFormProps = {
  publishableKey: string;
  // Asks the API for the Checkout Session; called once when the form opens.
  startSession: () => Promise<CardSession>;
  // 'pay' adds the name and address (for the invoice and VAT) and the total on the button; 'card' is the card box alone.
  mode: 'pay' | 'card';
  submitLabel: string;
  // Shown on the button while it works: "Paying…", "Saving…".
  busyLabel: string;
  // Told when a payment starts and ends, so the window can lock its Close button meanwhile.
  onBusyChange?: (busy: boolean) => void;
  // The signed-in person's name, filled in as the invoice name; they can change it.
  payerName?: string;
  // Awaited: the button keeps loading until it resolves (the change has come back from Stripe).
  onDone: () => void | Promise<void>;
};

export default function SecureCardForm({
  publishableKey,
  startSession,
  mode,
  submitLabel,
  busyLabel,
  onBusyChange,
  payerName = '',
  onDone,
}: SecureCardFormProps) {
  const cardBox = useRef<HTMLDivElement>(null);
  const [actions, setActions] = useState<StripeCheckoutLoadActionsSuccess | null>(null);
  const [session, setSession] = useState<StripeCheckoutSession | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [cardComplete, setCardComplete] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusyState] = useState(false);
  const cardElement = useRef<{ update: (options: { readOnly: boolean }) => void } | null>(null);
  // While paying, nothing can change: our fields are disabled and Stripe's card box is read-only.
  const setBusy = (next: boolean) => {
    setBusyState(next);
    cardElement.current?.update({ readOnly: next });
    onBusyChange?.(next);
  };
  const savedAddress = useRef<SavedBillingAddress | null>(null);
  const address = useFormState(billingAddressSchema, { ...EMPTY_ADDRESS, name: payerName });

  useEffect(() => {
    let stop = () => {};
    let gone = false;
    (async () => {
      const stripe = await stripeFor(publishableKey);
      if (!stripe || gone) return;
      const started = startSession();
      const checkout = stripe.initCheckoutElementsSdk({
        clientSecret: started.then((session) => session.clientSecret),
        elementsOptions: { appearance: stripeAppearance(), fonts: STRIPE_FONTS, loader: 'never' },
      });
      checkout.on('change', setSession);
      // Changing card: the address Stripe already has goes back with the card, so the card box needn't ask again.
      savedAddress.current = mode === 'card' ? ((await started).billingAddress ?? null) : null;
      if (gone) return;
      const ourAddress = mode === 'pay' || savedAddress.current !== null;
      const card = checkout.createPaymentElement({
        layout: 'tabs',
        // No Stripe Link sign-up inside the card box: it asks for a name and phone again, beside our own fields.
        wallets: { link: 'never' },
        // Stripe's own "you authorize… to charge you" line is replaced by ours, above Pay (see ChargeTerms).
        terms: { card: 'never' },
        // The name and address come from us (our fields to pay, Stripe's saved ones to change card), never the box.
        ...(ourAddress ? { fields: { billingDetails: { name: 'never', address: 'never' } } } : {}),
      });
      cardElement.current = card;
      // Stripe's box resizes a few times as it draws. Show it only once it is drawn and its height has stayed put
      // for a moment; until then it is out of the layout and our skeleton, of the same height, holds its place.
      let readyNow = false;
      let settle: ReturnType<typeof setTimeout> | undefined;
      const settled = () => {
        clearTimeout(settle);
        settle = setTimeout(() => {
          if (!gone) setDrawn(true);
        }, SETTLE_MS);
      };
      // Stripe says when the card number, expiry and code are all typed in full.
      card.on('change', (event) => setCardComplete(event.complete));
      card.on('ready', () => {
        readyNow = true;
        settled();
      });
      const box = cardBox.current;
      const resizes = new ResizeObserver(() => {
        if (readyNow) settled();
      });
      if (box) {
        resizes.observe(box);
        card.mount(box);
      }
      stop = () => {
        clearTimeout(settle);
        resizes.disconnect();
        card.destroy();
      };
      const loaded = await checkout.loadActions();
      if (gone) return;
      if (loaded.type === 'error') {
        setError(loaded.error.message);
        return;
      }
      setActions(loaded.actions);
      setSession(loaded.actions.getSession());
    })().catch(() => setError('Sorry, the payment form didn’t open. Try again.'));
    return () => {
      gone = true;
      stop();
    };
  }, [publishableKey, startSession, mode]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!actions) return;
    const billing = mode === 'pay' ? address.validate() : null;
    if (mode === 'pay' && !billing) return;
    setBusy(true);
    setError(undefined);
    try {
      const contact = billing ? { ...billing, state: '', postalCode: billing.postcode } : savedAddress.current;
      if (contact) {
        const saved = await actions.updateBillingAddress({
          name: contact.name,
          address: {
            country: contact.country,
            line1: contact.line1,
            // Every field is sent, empty ones as '', as the card box no longer asks for any of them.
            line2: contact.line2,
            city: contact.city,
            state: contact.state,
            postal_code: contact.postalCode,
          },
        });
        if (saved.type === 'error') {
          setError(saved.error.message);
          return;
        }
      }
      const result = await actions.confirm({ redirect: 'if_required' });
      if (result.type === 'error') {
        setError(result.error.message);
        return;
      }
      await onDone();
    } catch {
      // Stripe throws (rather than returns) for a set-up mistake; never leave Pay doing nothing.
      setError('Sorry, we couldn’t take the payment. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const ready = drawn && Boolean(actions);
  // Save or Pay stays off until every box is filled in: the card in full, and to pay, every address box it needs.
  const filled = cardComplete && (mode === 'card' || addressFilled(address.values));
  const total = mode === 'pay' ? session?.total.total.amount : undefined;
  return (
    <form noValidate onSubmit={submit} className="relative">
      {/* The real form is laid out from the start, hidden until Stripe's card box is drawn and still, so the window
          never changes height; one skeleton of the whole form covers it meanwhile. */}
      <div className={cn('grid gap-4', !ready && 'invisible')} aria-hidden={!ready || undefined}>
        {/* Who pays and where first, then the card last, then our terms line right above Pay. */}
        {mode === 'pay' ? (
          <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
            <BillingAddressFields form={address} />
          </fieldset>
        ) : null}
        {/* Stripe owns the box it mounts into. Its place is kept at its drawn height while it loads out of sight. */}
        <div className="relative" style={{ minHeight: CARD_BOX_HEIGHT }}>
          <div ref={cardBox} className={cn(!ready && 'absolute inset-x-0 top-0')} />
        </div>
        <ChargeTerms mode={mode} price={session?.total.subtotal.amount} />
        <FormError message={error} />
        <Button type="submit" loading={busy} disabled={!ready || !filled}>
          {busy ? busyLabel : total ? `${submitLabel} ${total}` : submitLabel}
        </Button>
      </div>
      {ready ? null : <FormSkeleton withAddress={mode === 'pay'} />}
    </form>
  );
}

/** Every address box that must be filled has something in it (whether it is right is checked on Pay). */
function addressFilled(address: BillingAddress): boolean {
  const needed = [address.name, address.country, address.line1, address.city];
  if (!postcodeFor(address.country).optional) needed.push(address.postcode);
  return needed.every((value) => value.trim() !== '');
}

/**
 * The customer's agreement to repeat card payments, which card rules require before a subscription's first charge.
 * Ours instead of Stripe's, so it names the price and how to stop.
 */
function ChargeTerms({ mode, price }: { mode: 'pay' | 'card'; price?: string }) {
  return (
    <p className="text-muted text-sm">
      {mode === 'pay'
        ? `You’ll be charged ${price ? `${price} a month` : 'monthly'}${PLUS_VAT} until you cancel. You can cancel any time in Settings.`
        : 'This card will be used for your monthly Leadoko payments until you cancel. You can cancel any time in Settings.'}
    </p>
  );
}

/** The whole form's shape, over the hidden form: our fields, Stripe's card box, our terms line, then the button. */
function FormSkeleton({ withAddress }: { withAddress: boolean }) {
  return (
    <div aria-hidden className="absolute inset-0 grid content-start gap-4 overflow-hidden">
      {withAddress ? (
        <>
          <SkeletonField />
          <SkeletonField />
          <SkeletonField />
          <SkeletonField />
          <div className="grid grid-cols-2 gap-4">
            <SkeletonField />
            <SkeletonField />
          </div>
        </>
      ) : null}
      <div className="grid content-start gap-4" style={{ height: CARD_BOX_HEIGHT }}>
        <SkeletonField box="h-[42px]" />
        <div className="grid grid-cols-2 gap-3">
          <SkeletonField box="h-[42px]" />
          <SkeletonField box="h-[42px]" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Skeleton wait={false} className="h-3.5 w-full" />
        <Skeleton wait={false} className="h-3.5 w-1/2" />
      </div>
      <Skeleton wait={false} className="h-12 w-full rounded-[10px]" />
    </div>
  );
}

function SkeletonField({ box = 'h-[50px]' }: { box?: string }) {
  return (
    <div className="grid gap-2">
      <Skeleton wait={false} className="h-[18px] w-28" />
      <Skeleton wait={false} className={cn('w-full rounded-[10px]', box)} />
    </div>
  );
}
