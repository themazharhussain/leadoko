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
      className="flex content-start gap-1 overflow-x-auto text-[15px] md:sticky md:top-6 md:grid md:self-start"
    >
      {DOCUMENTS.map((doc) => {
        const current = pathname === doc.href;

        return (
          <Link
            key={doc.href}
            href={doc.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'whitespace-nowrap rounded-md px-3 py-2 no-underline hover:bg-line hover:text-ink',
              current ? 'bg-line font-bold text-ink' : 'text-muted'
            )}
          >
            {doc.label}
          </Link>
        );
      })}
    </nav>
  );
}
