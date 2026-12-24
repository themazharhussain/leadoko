import { LogoMark } from '@leadoko/ui/components/icons';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import type { Metadata } from 'next';

// Next.js returns HTTP 404 and adds its own noindex tag; this one overrides the site-wide
// "index, follow" from the root layout, so the two tags agree.
export const metadata: Metadata = { title: 'Page not found', robots: { index: false, follow: true } };

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-hero px-4 py-16 text-center text-ink">
      <div className="grid justify-items-center gap-5">
        <LogoMark className="size-12" />
        <h1 className="font-display text-[clamp(36px,5.4vw,60px)] leading-none">
          Page not <span className="text-brand-strong">found.</span>
        </h1>
        <p className="text-muted">The page you’re looking for doesn’t exist or has moved.</p>
        <ButtonLink variant="primary" href={ROUTES.home}>
          Back to Leadoko
        </ButtonLink>
      </div>
    </main>
  );
}
