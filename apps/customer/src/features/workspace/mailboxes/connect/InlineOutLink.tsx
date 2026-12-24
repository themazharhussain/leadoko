import type { ReactNode } from 'react';

/** A link inside a sentence to a Google or Microsoft page, opened in a new tab. OutLink is the button version. */
export default function InlineOutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-bold text-ink underline underline-offset-4"
    >
      {children}
    </a>
  );
}
