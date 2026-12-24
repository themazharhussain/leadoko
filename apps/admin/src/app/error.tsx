'use client';

import Button from '@leadoko/ui/components/ui/Button';

/** Last-resort error screen. Never shows the error itself: no stack, URL or response body. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-4 py-16 text-center">
      <div className="grid justify-items-center gap-4">
        <h1 className="font-heading font-extrabold text-3xl">Something went wrong.</h1>
        <p className="text-muted">Please try again. If it keeps happening, sign out and back in.</p>
        <Button size="lg" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
