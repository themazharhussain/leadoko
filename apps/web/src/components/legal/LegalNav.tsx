'use client';

import { ROUTES } from '@leadoko/ui/constants/routes';
import { cn } from '@leadoko/ui/utils/cn';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const DOCUMENTS = [
  { label: 'Terms of use', href: ROUTES.terms },
  { label: 'Privacy policy', href: ROUTES.privacy },
  { label: 'Refunds and cancellation', href: ROUTES.refunds },
  { label: 'Cookie policy', href: ROUTES.cookies },
] as const;

export default function LegalNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Legal documents"
      className="flex min-w-0 flex-wrap content-start gap-1.5 text-[15px] md:sticky md:top-28 md:grid md:self-start"
    >
      {DOCUMENTS.map((doc) => {
        const current = pathname === doc.href;

        return (
          <Link
            key={doc.href}
            href={doc.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 no-underline md:border-transparent',
              current
                ? 'border-transparent bg-brand font-semibold text-white'
                : 'border-line text-muted hover:bg-hover hover:text-ink'
            )}
          >
            {doc.label}
          </Link>
        );
      })}
    </nav>
  );
}
