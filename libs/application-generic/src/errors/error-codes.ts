// One code per failure we understand. Logs, Sentry and the customer's screen all use the same code,
// so a support question and a log search use the same words. Later modules add their own codes here.
export const ERRORS = {
  VALIDATION_FAILED: { status: 400, message: 'Some details are missing or not valid. Check the form and try again.' },
  UNAUTHENTICATED: { status: 401, message: 'Please sign in to continue.' },
  FORBIDDEN: { status: 403, message: 'You do not have permission to do that.' },
  NOT_FOUND: { status: 404, message: 'We could not find that.' },
  WORKSPACE_PAUSED: {
    status: 409,
    message: 'Your account is paused by Leadoko, so nothing can be sent. We’ll be in touch.',
  },
  WORKSPACE_ALREADY_PAUSED: { status: 409, message: 'This customer is already paused.' },
  WORKSPACE_NOT_PAUSED: { status: 409, message: 'This customer is not paused.' },
  STAFF_ALREADY_SUPER_ADMIN: { status: 409, message: 'They’re already a super admin.' },
  STAFF_CANNOT_REMOVE_SELF: { status: 409, message: 'You can’t remove yourself. Ask another super admin.' },
  RATE_LIMITED: { status: 429, message: 'Too many requests. Wait a moment and try again.' },
  INTERNAL: { status: 500, message: 'Something went wrong on our side. We have been alerted.' },
  INVALID_CURSOR: { status: 400, message: 'That page link is not valid any more. Go back to the first page.' },

  // Sign-in and sign-up links (docs/sign-in.md)
  // The real reply names the minutes left (sign-in-links.service.ts); this is the fallback wording.
  SIGN_IN_LINKS_LIMITED: { status: 429, message: 'Too many links asked for. Try again in a few minutes.' },
  INVALID_CALLBACK_URL: {
    status: 400,
    message: 'That page is not part of Leadoko, so we cannot send you there. Go back to Leadoko and try again.',
  },

  // Mailbox connection (docs/connect.md)
  CONNECT_METHOD_OFF: { status: 400, message: 'This way of connecting an inbox is not available yet.' },
  MAILBOX_PROVIDER_UNSUPPORTED: {
    status: 400,
    message: 'This inbox connects another way. Choose its provider on the "Add inbox" screen.',
  },
  MAILBOX_NOT_APP_PASSWORD: {
    status: 400,
    message:
      'Use a Google app password: 16 letters from myaccount.google.com/apppasswords, not your Google password. ' +
      'It needs 2-Step Verification turned on.',
  },
  MAILBOX_WRONG_APP_PASSWORD: {
    status: 400,
    message: 'Google did not accept that app password. Create a new one and try again.',
  },
  MAILBOX_WRONG_PASSWORD: {
    status: 400,
    message:
      'The mail server did not accept that login. Check the address and password. Zoho, Yahoo, iCloud and AOL ' +
      'need an app password when two-step sign-in is on.',
  },
  MAILBOX_SERVER_SETTINGS_NEEDED: {
    status: 400,
    message: "We do not know this provider's server settings. Enter them under Server settings.",
  },
  MAILBOX_SERVER_NOT_ALLOWED: {
    status: 400,
    message: 'That mail server address is not allowed. Use the public server name your provider gives you.',
  },
  MAILBOX_CERTIFICATE_INVALID: {
    status: 400,
    message: 'The mail server did not present a valid certificate. Check the server name.',
  },
  MAILBOX_SERVER_UNREACHABLE: {
    status: 502,
    message: "We could not reach your email provider's server. Try again in a few minutes.",
  },
  MAILBOX_NOT_TESTABLE: {
    status: 409,
    message: 'A placement test can only start on an inbox that is connected and not yet warming up.',
  },
  MAILBOX_ALREADY_CONNECTED: {
    status: 409,
    message: 'This inbox is already connected to another Leadoko account.',
  },
  // A Microsoft account can use any email address as its username, while that address's mail goes elsewhere.
  MAILBOX_HOSTED_BY_GOOGLE: {
    status: 400,
    message: 'Email for this address is handled by Google, not Microsoft. Connect it with Google instead.',
  },
  MAILBOX_HOSTED_ELSEWHERE: {
    status: 400,
    message: 'Email for this address is handled by another provider, not Microsoft. Connect it as another provider.',
  },
  MAILBOX_WRONG_ACCOUNT: {
    status: 400,
    message: 'You signed in with a different account. Sign in as the inbox you are reconnecting.',
  },
  MAILBOX_PERMISSIONS_MISSING: {
    status: 400,
    message: 'Some permissions were not approved, so we cannot send and read replies. Connect again and approve all.',
  },
  MICROSOFT_ADMIN_APPROVAL_NEEDED: {
    status: 400,
    message: 'Your organisation needs an admin to approve Leadoko first. Send them the approval link.',
  },
  CONNECT_CANCELLED: {
    status: 400,
    message:
      'The Microsoft sign-in was cancelled, so nothing was connected. If it said "Approval required", your ' +
      "company's admin must approve Leadoko first: send them the approval link.",
  },
  CONNECT_EXPIRED: { status: 400, message: 'That connect link has expired or was already used. Start again.' },
  GRANT_DOMAIN_TAKEN: { status: 409, message: 'This domain is already connected to another Leadoko account.' },
  GRANT_PROOF_MISSING: {
    status: 400,
    message: 'We could not find the DNS record yet. Check it is added exactly as shown; it can take a few minutes.',
  },
  GRANT_WRONG_COMPANY: {
    status: 400,
    message: 'That approval came from a different company from the domain you entered. Ask an administrator there.',
  },
  GRANT_PERSONAL_DOMAIN: {
    status: 400,
    message: 'That is a personal email address, not a company. Connect one inbox instead.',
  },
  GRANT_WORKSPACE_ACCOUNT_NEEDED: {
    status: 400,
    message: 'Sign in with your company’s Google Workspace account, not a personal Gmail account.',
  },
  MICROSOFT_ADMIN_NOT_PROVED: {
    status: 400,
    message:
      'That account can’t approve apps for this company. Sign in with Microsoft as one of its Global Administrators.',
  },
  GRANT_ADMIN_NOT_PROVED: {
    status: 400,
    message: 'That account is not a super admin of this domain. Sign in with Google as one of its super admins.',
  },
  GRANT_NOT_APPROVED: {
    status: 400,
    message: 'The company admin approval is not in place yet. Check the steps; changes can take a few minutes.',
  },

  // Sending from a connected mailbox (docs/sending.md)
  MAILBOX_AUTH_FAILED: {
    status: 400,
    message:
      'Your email provider stopped accepting our sign-in for this inbox, so it has stopped sending. Reconnect it.',
  },
  MAILBOX_SEND_DEFERRED: {
    status: 502,
    message: 'Your email provider did not take the email just now. We will try again shortly.',
  },
  MAILBOX_SEND_REJECTED: {
    status: 400,
    message: 'Your email provider refused to send this email, so it was not sent.',
  },
  MAILBOX_SEND_UNCONFIRMED: {
    status: 502,
    message: 'We could not confirm this email was sent, so we will not send it again in case it arrived.',
  },

  // Signatures (docs/signature.md)
  SIGNATURE_TOO_LARGE: {
    status: 400,
    message: 'This signature is too long. Keep it under 20,000 characters, or remove large pictures and styling.',
  },
  SIGNATURE_PLACEHOLDER_UNKNOWN: {
    status: 400,
    message: 'This signature has a placeholder we cannot fill. Use first name, last name, full name or email.',
  },
  SIGNATURE_IMPORT_UNSUPPORTED: {
    status: 400,
    message:
      'Only inboxes connected through a whole company Google connection can bring in their Gmail signature. ' +
      'Paste it instead.',
  },

  // Reading new mail (docs/reading.md)
  MAILBOX_READ_FAILED: {
    status: 502,
    message: 'We could not check this inbox for new mail just now. We will try again shortly.',
  },
  WARMUP_ACTION_FAILED: {
    status: 502,
    message: 'We could not finish a warm-up step in this inbox just now. We will try again shortly.',
  },

  // Lead finding (docs/outreach.md)
  PAID_CALLS_OFF: {
    status: 503,
    message: 'Lead finding is switched off at the moment. Please try again later.',
  },
  AI_UNAVAILABLE: {
    status: 503,
    message: 'We could not plan this brief just now. Please try again in a few minutes.',
  },
  HUNTER_NO_CREDITS: { status: 503, message: 'Lead finding is paused while we top up. Please try again later.' },
  HUNTER_UNAVAILABLE: {
    status: 502,
    message: 'Our company search is not answering just now. We will try again shortly.',
  },

  // The seed-inbox supplier (libs/application-generic/src/providers/zapmail). Its name never appears in a customer-facing message.
  ZAPMAIL_UNAVAILABLE: {
    status: 502,
    message: 'We couldn’t complete that just now. Please try again shortly.',
  },
  ZAPMAIL_REFUSED: {
    status: 502,
    message: 'We couldn’t complete that just now. Our team has been alerted.',
  },
  ZAPMAIL_WALLET_LOW: {
    status: 503,
    message: 'We couldn’t complete that just now. Our team has been alerted.',
  },
  VERIFIER_UNAVAILABLE: {
    status: 502,
    message: 'Our email checker is not answering just now. We will try again shortly.',
  },
  PROVIDER_RATE_LIMITED: { status: 429, message: 'Too many lookups at once. We will try again shortly.' },
  // Billing (docs/billing.md)
  BILLING_OFF: { status: 503, message: 'Plans and payments are not available right now. Please try again later.' },
  BILLING_NO_PLAN: { status: 409, message: 'Please choose a plan first.' },
  BILLING_ALREADY_SUBSCRIBED: { status: 409, message: 'You already have a plan. Change it from Your plan instead.' },
  BILLING_SAME_PLAN: { status: 409, message: 'You’re already on this plan.' },
  BILLING_CARD_DECLINED: {
    status: 402,
    message: 'Sorry, your card was declined. Try another card.',
  },
  BILLING_NOTHING_DUE: { status: 409, message: 'Nothing to pay right now.' },
  CAMPAIGN_NO_EMAIL_ACCOUNT: {
    status: 409,
    message: 'Connect an email account first.',
  },
  CAMPAIGN_ACCOUNTS_GETTING_READY: {
    status: 409,
    message: 'Your email accounts are still getting ready. You can start once the first one is ready.',
  },
  CONTACT_ALREADY_EMAILED: {
    status: 409,
    message: 'We’ve already emailed them, so they stay on record. Add them to do not contact instead.',
  },
  LEAD_LIMIT_REACHED: {
    status: 409,
    message: 'This month’s emails are used up. Sending starts again next month.',
  },
  BRIEF_CAMPAIGN_MISSING: {
    status: 400,
    message: 'Choose a campaign for this brief to feed.',
  },

  // Admin (docs/admin.md)
  CONTROL_READ_ONLY: {
    status: 400,
    message: 'This switch is set in the server settings, not here. Change it in .env and restart the engine.',
  },

  // Replies (docs/replies.md)
  REPLY_ALREADY_ANSWERED: { status: 409, message: 'You have already replied to this person from Leadoko.' },
  REPLY_MAILBOX_MISSING: {
    status: 409,
    message: 'The email account that received this reply is no longer connected, so we cannot answer from it.',
  },
  REPLY_NO_ADDRESS: { status: 409, message: 'This reply came without a sender address, so we cannot answer it.' },

  // Writing help (docs/replies.md, Writing help)
  WRITING_OFF: {
    status: 503,
    message: 'Writing help is switched off at the moment. Write it yourself for now, or try again later.',
  },
  WRITING_FAILED: { status: 502, message: 'We could not write that just now. Please try again.' },

  // Team (docs/portal.md, Team): one person belongs to one workspace.
  MEMBER_NOT_INVITABLE: {
    status: 409,
    message: 'This person can’t be added to a workspace. Try a different email address.',
  },
  MEMBER_HAS_WORKSPACE: {
    status: 409,
    message: 'This person already has their own Leadoko workspace. Each person can be in one workspace only.',
  },

  // New campaign (docs/campaigns.md, Draft)
  // The real reply names the campaign (campaigns.service.ts); this is the fallback wording.
  CAMPAIGN_NAME_TAKEN: { status: 409, message: 'You already have a campaign with that name. Choose another name.' },
  DRAFT_UNAVAILABLE: { status: 503, message: 'Leadoko can’t set this up right now. Try again later.' },
  DRAFT_FAILED: { status: 502, message: 'We could not set that up just now. Please try again.' },
} as const;

export type ErrorCode = keyof typeof ERRORS;

/**
 * An error we expected and can explain. Its message is safe to show the customer. `detail` is for our logs only,
 * for when one customer-facing code has several causes; it is never sent in a reply and must hold no secrets.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly detail?: string;

  constructor(code: ErrorCode, message: string = ERRORS[code].message, detail?: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = ERRORS[code].status;
    this.detail = detail;
  }
}
