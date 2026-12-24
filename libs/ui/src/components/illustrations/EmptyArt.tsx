import type { ReactNode } from 'react';

// The small drawings above an empty list (EmptyState `art`). One style for all of them: a soft round backdrop, line
// art in the theme's line colour on panel-white shapes, and one touch of brand violet. Theme colour classes only, so they
// follow light and dark mode. Decorative, so hidden from screen readers; the title says what the page means.

export type EmptyArtName =
  | 'campaigns'
  | 'people'
  | 'inbox'
  | 'emails'
  | 'search'
  | 'blocked'
  | 'invoices'
  | 'accounts'
  | 'websites'
  | 'team';

const SHAPE = 'fill-panel stroke-line-focus';
const LINE = 'fill-none stroke-line-focus';
const ACCENT = 'fill-brand';

const ART: Record<EmptyArtName, ReactNode> = {
  campaigns: (
    <>
      <path d="M80 18 104 50 80 82 56 50Z" className={SHAPE} />
      <path d="M80 18 80 82M56 50h48" className={LINE} />
      <path d="M80 18 104 50H80Z" className={ACCENT} />
      <path d="M80 82c-6 8 6 12 0 20s6 10 2 14" className={LINE} />
      <path d="m74 92 6 2-4 4ZM82 104l6-1-2 5Z" className={ACCENT} />
    </>
  ),
  people: (
    <>
      <rect x="40" y="36" width="56" height="44" rx="8" className={SHAPE} />
      <rect x="64" y="46" width="56" height="44" rx="8" className={SHAPE} />
      <circle cx="80" cy="62" r="7" className={ACCENT} />
      <path d="M93 58h18M93 66h12M74 78h36" className={LINE} />
    </>
  ),
  inbox: (
    <>
      <path d="M42 62 54 34h52l12 28v26a6 6 0 0 1-6 6H48a6 6 0 0 1-6-6Z" className={SHAPE} />
      <path d="M42 62h22l4 8h24l4-8h22" className={LINE} />
      <path d="M80 54c-6-6-14-1-10 6l10 9 10-9c4-7-4-12-10-6Z" className={ACCENT} />
    </>
  ),
  emails: (
    <>
      <rect x="46" y="30" width="62" height="44" rx="6" className={SHAPE} />
      <rect x="52" y="44" width="62" height="44" rx="6" className={SHAPE} />
      <path d="m52 50 31 21 31-21" className={LINE} />
      <rect x="100" y="36" width="18" height="12" rx="3" className={ACCENT} />
    </>
  ),
  search: (
    <>
      <rect x="40" y="30" width="58" height="62" rx="8" className={SHAPE} />
      <path d="M50 44h34M50 54h24M50 64h30" className={LINE} />
      <circle cx="96" cy="70" r="15" className={SHAPE} />
      <path d="m107 81 13 13" className={LINE} strokeWidth="4" />
      <circle cx="96" cy="70" r="5" className={ACCENT} />
    </>
  ),
  blocked: (
    <>
      <rect x="42" y="30" width="64" height="62" rx="8" className={SHAPE} />
      <path d="M52 44h40M52 54h28M52 64h34M52 74h22" className={LINE} />
      <circle cx="104" cy="78" r="15" className={ACCENT} />
      <path d="M97 78h14" className="fill-none stroke-panel" strokeWidth="4" />
    </>
  ),
  invoices: (
    <>
      <path d="M56 24h48v70l-6-4-6 4-6-4-6 4-6-4-6 4-6-4-6 4Z" className={SHAPE} />
      <path d="M64 40h32M64 50h22M64 60h28" className={LINE} />
      <rect x="64" y="70" width="18" height="8" rx="2" className={ACCENT} />
    </>
  ),
  accounts: (
    <>
      <rect x="44" y="34" width="72" height="50" rx="8" className={SHAPE} />
      <path d="m44 42 36 24 36-24" className={LINE} />
      <circle cx="112" cy="36" r="10" className={ACCENT} />
      <path d="M112 31v10M107 36h10" className="fill-none stroke-panel" />
    </>
  ),
  websites: (
    <>
      <circle cx="80" cy="60" r="30" className={SHAPE} />
      <path d="M50 60h60M80 30c-12 16-12 44 0 60M80 30c12 16 12 44 0 60M56 44h48M56 76h48" className={LINE} />
      <circle cx="104" cy="84" r="7" className={ACCENT} />
    </>
  ),
  team: (
    <>
      <circle cx="66" cy="50" r="12" className={SHAPE} />
      <path d="M44 88c0-14 10-22 22-22s22 8 22 22Z" className={SHAPE} />
      <circle cx="96" cy="54" r="10" className={SHAPE} />
      <path d="M84 72c4-3 8-4 12-4 10 0 18 7 18 20H90" className={SHAPE} />
      <circle cx="112" cy="40" r="6" className={ACCENT} />
    </>
  ),
};

/** One of the empty-state drawings, 160 by 120. */
export default function EmptyArt({ name }: { name: EmptyArtName }) {
  return (
    <svg
      viewBox="0 0 160 120"
      className="h-[120px] w-[160px]"
      aria-hidden="true"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="80" cy="60" r="54" className="fill-hover" />
      {ART[name]}
    </svg>
  );
}
