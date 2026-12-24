// Which email answers a sign-in or sign-up request (docs/security.md). The reply to the request is the same in every
// case. Signing in without an account sends nothing (decided 5 Nov 2026), so the form can never be used to email
// strangers; the page itself tells a new person to create a free account.

/** What the person asked for: the sign-in page or the sign-up page. */
export type LinkIntent = 'sign-in' | 'sign-up';

export type LinkEmail =
  // The usual sign-in link. For a new person on the sign-up page, opening it creates the account.
  | 'sign-in-link'
  // A sign-in link to the account they already have, sent when they tried to sign up again.
  | 'existing-account-link'
  // Nothing: they tried to sign in without an account.
  | 'none';

// Better Auth hands sendMagicLink the request's `metadata`, so this key carries our choice of email across.
export const LINK_EMAIL_METADATA_KEY = 'leadokoEmail';
// A team invite (libs/application-generic/src/workspaces/members.service.ts): the link is the same, the email names who invited them.
export const INVITE_EMAIL_METADATA = 'invite-link';

export type InviteDetails = { workspaceName: string; invitedBy: string };

// A sign-in link works once and for this long.
export const SIGN_IN_LINK_MINUTES = 10;
export const SIGN_IN_LINK_SECONDS = SIGN_IN_LINK_MINUTES * 60;

export function chooseLinkEmail(intent: LinkIntent, hasAccount: boolean): LinkEmail {
  if (intent === 'sign-in') return hasAccount ? 'sign-in-link' : 'none';
  return hasAccount ? 'existing-account-link' : 'sign-in-link';
}

/** The email sendMagicLink should use. Anything unexpected falls back to the plain sign-in link. */
export function linkEmailFromMetadata(metadata: Record<string, unknown> | undefined): LinkEmail {
  return metadata?.[LINK_EMAIL_METADATA_KEY] === 'existing-account-link' ? 'existing-account-link' : 'sign-in-link';
}

/** The invite behind a link, or null when the link is not an invite or its details are not both plain text. */
export function inviteFromMetadata(metadata: Record<string, unknown> | undefined): InviteDetails | null {
  if (metadata?.[LINK_EMAIL_METADATA_KEY] !== INVITE_EMAIL_METADATA) return null;
  const invite = metadata.invite as Partial<InviteDetails> | undefined;
  if (typeof invite?.workspaceName !== 'string' || typeof invite.invitedBy !== 'string') return null;
  return { workspaceName: invite.workspaceName, invitedBy: invite.invitedBy };
}
