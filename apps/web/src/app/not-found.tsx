import { KiteMark } from '@leadoko/ui/components/icons';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import type { Metadata } from 'next';

// Next.js returns HTTP 404 and adds its own noindex tag; this one overrides the site-wide
// "index, follow" from the root layout, so the two tags agree.
export const metadata: Metadata = { title: 'Page not found', robots: { index: false, follow: true } };

export default function NotFound() {
  return (
    <main data-mode="dark" className="grid min-h-dvh place-items-center bg-night px-4 py-16 text-center text-ink">
      <div className="grid justify-items-center gap-5">
        <KiteMark className="h-16 w-12" />
        <h1 className="font-bold font-heading text-[clamp(40px,6vw,72px)] leading-none tracking-[-0.04em]">
          This kite flew off.
        </h1>
        <p className="text-muted">The page you’re looking for doesn’t exist or has moved.</p>
        <ButtonLink variant="kite" href={ROUTES.home}>
          Back to Leadoko
        </ButtonLink>
      </div>
    </main>
  );
}
