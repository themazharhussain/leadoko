'use client';

import Button from '@leadoko/ui/components/ui/Button';

/** Last-resort error screen. Never shows the error itself: no stack, URL or response body. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main data-mode="dark" className="grid min-h-dvh place-items-center bg-hero px-4 py-16 text-center text-ink">
      <div className="grid justify-items-center gap-5">
        <h1 className="font-normal font-serif-display text-[clamp(36px,5vw,60px)] leading-none">
          Something went wrong.
        </h1>
        <p className="text-muted">Please try again. If it keeps happening, sign out and back in.</p>
        <Button variant="light" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
