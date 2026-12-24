'use client';

import { ChevronRightIcon, ExternalLinkIcon, TickIcon } from '@leadoko/ui/components/icons';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

// Small wizard pieces, copied from the customer connect flow so the seed connect looks identical: an admin area never
// imports workspace code (apps/web/CLAUDE.md, Areas).

// Google's own pages for an app password.
export const GOOGLE_TWO_STEP = 'https://myaccount.google.com/signinoptions/twosv';
export const GOOGLE_APP_PASSWORDS = 'https://myaccount.google.com/apppasswords';
export const GOOGLE_ADMIN_DELEGATION = 'https://admin.google.com/ac/owl/domainwidedelegation';

// These forms take a seed inbox's login, never the signed-in staff member's, so password managers must not fill one in.
const IGNORE_PW = { 'data-1p-ignore': true, 'data-lpignore': 'true' } as const;
export const NO_AUTOFILL_EMAIL = { autoComplete: 'off', ...IGNORE_PW } as const;
export const NO_AUTOFILL_PASSWORD = { autoComplete: 'new-password', ...IGNORE_PW } as const;

/** Where a wizard is: done steps ticked, the current one dark. `at` is 1-based. */
export function StepPills({ labels, at }: { labels: readonly string[]; at: number }) {
  return (
    <ol className="flex flex-wrap gap-2">
      {labels.map((label, index) => {
        const step = index + 1;
        return (
          <li
            key={label}
            aria-current={step === at ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2 rounded-full border-[1.5px] py-1.5 pr-3.5 pl-1.5 font-bold text-sm',
              step === at ? 'border-ink text-ink' : 'border-line text-muted'
            )}
          >
            <span
              className={cn(
                'grid size-[26px] place-items-center rounded-full text-[13px]',
                step < at ? 'bg-ok-soft text-ok' : step === at ? 'bg-ink text-canvas' : 'bg-hover'
              )}
            >
              {step < at ? <TickIcon className="size-4 stroke-[2.2]" /> : step}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/** A breadcrumb of where in Google Admin the super admin must click. */
export function Breadcrumb({ parts }: { parts: readonly string[] }) {
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-muted text-sm">
      {parts.map((part, index) => (
        <span key={part} className="contents">
          {index ? <ChevronRightIcon className="size-3.5" /> : null}
          <span className="rounded-lg border border-line bg-canvas px-2.5 py-1 font-bold text-ink">{part}</span>
        </span>
      ))}
    </p>
  );
}

/** A link inside a sentence to a Google page, opened in a new tab. */
export function InlineOutLink({ href, children }: { href: string; children: ReactNode }) {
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

/** A button to a Google page, opened in a new tab, with the icon that says so. */
export function OutLink({ href, children }: { href: string; children: string }) {
  return (
    <ButtonLink href={href} target="_blank" rel="noopener noreferrer" variant="ghost">
      {children}
      <ExternalLinkIcon className="size-4" />
    </ButtonLink>
  );
}

/** A short list with green ticks: what Leadoko does, what a connect gives. */
export function TickList({ items }: { items: readonly ReactNode[] }) {
  return (
    <ul className="grid gap-2 text-[15px]">
      {items.map((item, index) => (
        // The items are a fixed list that never reorders, so their place is a stable key.
        <li key={index} className="flex items-start gap-2">
          <TickIcon className="mt-0.5 size-4 flex-none stroke-[2.2] text-ok" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** The bottom row of one screen: a quiet note, then its buttons. */
export function ModalActions({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5 border-line border-t pt-4">
      {note ? <span className="mr-auto text-muted text-sm">{note}</span> : null}
      {children}
    </div>
  );
}
