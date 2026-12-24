import { ROUTES } from '../../constants/routes';
import { SITE } from '../../constants/site';
import { LogoMark } from '../icons';
import ButtonLink from '../ui/ButtonLink';

/** The page every dashboard shows for an address that does not exist. */
export default function NotFoundPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas px-4 py-16 text-center">
      <div className="grid justify-items-center gap-4">
        <LogoMark className="size-14" />
        <p className="font-medium font-mono text-muted text-sm tabular-nums">404</p>
        <h1 className="font-heading font-semibold text-3xl">Page not found</h1>
        <p className="max-w-[40ch] text-muted">This page doesn’t exist or has moved.</p>
        <ButtonLink href={ROUTES.home}>Back to {SITE.name}</ButtonLink>
      </div>
    </main>
  );
}
