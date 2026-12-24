import { AppError } from '../errors/error-codes.js';

// A name one person types is later shown to someone else, often inside an email we send. Mail clients turn
// anything shaped like an address or a domain into a live link under our name, so names may hold no link of any
// kind. Escaping HTML is not enough on its own.

// 'reason' is a support-access reason, shown to other staff in the audit log.
export type NameKind = 'person' | 'workspace' | 'reason';

const MAX_LENGTH: Record<NameKind, number> = { person: 80, workspace: 80, reason: 300 };
const KIND_WORDS: Record<NameKind, string> = { person: 'name', workspace: 'workspace name', reason: 'reason' };

// Control characters and invisible formatting, including the bidi overrides used to disguise text.
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;
const MARKUP = /[<>{}[\]`\\]/;
const LINK_LIKE = [
  /@/,
  /:\/\//,
  /\bwww\./i,
  /\b\d{1,3}(\.\d{1,3}){3}\b/,
  // Anything shaped like a domain, e.g. "acme.com" or "pay.example.co.uk".
  /[\p{L}\p{N}-]+\.[\p{L}]{2,}/u,
];
// More than two combining marks on one letter is never a real name and can overflow surrounding text.
const STACKED_MARKS = /\p{M}{3,}/u;

/** Returns the cleaned name, or null when it cannot be shown to other people. */
export function normalizeDisplayName(raw: string, kind: NameKind): string | null {
  // NFKC folds full-width and look-alike dots and letters, so "acme．com" is caught as "acme.com".
  const name = raw.normalize('NFKC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();

  if (!name || name.length > MAX_LENGTH[kind]) return null;
  // Counted on the decomposed form, since NFKC merges the first mark into its letter and hides one.
  if (MARKUP.test(name) || STACKED_MARKS.test(name.normalize('NFD'))) return null;
  if (LINK_LIKE.some((pattern) => pattern.test(name))) return null;
  return name;
}

/** For names a person typed: refuses with a message they can act on. */
export function cleanDisplayName(raw: string, kind: NameKind): string {
  const name = normalizeDisplayName(raw, kind);
  if (name) return name;
  throw new AppError(
    'VALIDATION_FAILED',
    `Use a ${KIND_WORDS[kind]} of up to ${MAX_LENGTH[kind]} characters, without web or email addresses.`
  );
}

/** For names nobody can be asked to correct (from Google, Microsoft or an email address): drop, don't refuse. */
export function displayNameOrFallback(raw: string | null | undefined, kind: NameKind, fallback: string): string {
  return normalizeDisplayName(raw ?? '', kind) ?? fallback;
}
