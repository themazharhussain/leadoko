# Security

What the code guarantees. A change that breaks one of these is a broken promise to customers and to Google and Microsoft.

## Your provider keys

Each workspace enters its own Hunter, Anthropic and MillionVerifier keys in **Settings, API keys**.

- Stored encrypted with AES-256-GCM, using `MAILBOX_ENCRYPTION_KEY`, which lives outside the database. Encryption and
  decryption go through one helper (`libs/application-generic/src/crypto`), never a cipher called directly.
- Each sealed key is bound to its workspace and provider, so a stored value copied to another row cannot be opened.
- Before saving, a key is checked with one free call to its provider. The provider's own error text is never shown;
  the answer is "this key was not accepted" or "we could not check it right now". Saving is rate limited.
- After saving, a key is shown only as its last 4 characters. No API route returns the full key, ever.
- Only owners and admins of the workspace can add, replace or remove a key. Members cannot.
- A key is opened only inside the code that makes the one call that needs it, and only for its own workspace.
- Keys never appear in logs, error messages, audit entries or admin screens. Staff cannot read them either.
- Changes to keys are written to the audit log (who and when, never the value).
- There are no shared platform keys in the settings files: nothing about a customer's keys can leak through the server's
  environment.

## Mailbox logins

App passwords and OAuth tokens are sealed the same way and hidden from every query unless asked for by name. They are
opened only inside the sender, for the call that needs them. Disconnecting an inbox deletes its login in the same write
and queues deletion of its stored email data (30 days at most). We read only what the product needs: replies, bounces
and automatic replies to emails we sent. The rest of a mailbox is never stored, shown or logged.

Outgoing connections to customer-chosen mail servers resolve the name once, require every address to be public, connect
to that checked address, and verify the certificate against the name, so a server cannot be pointed at our own network.

## Secrets and startup

`BETTER_AUTH_SECRET`, `LINK_SIGNING_SECRET` and `MAILBOX_ENCRYPTION_KEY` must each be at least 32 bytes and different
from each other. The API and engine refuse to start without them, and with a list of anything else missing or invalid.
Back up `MAILBOX_ENCRYPTION_KEY`: without it stored logins and keys cannot be read. Settings files (`.env.*`) are never
committed.

## Sign-in

There are no passwords. A person enters an email address and receives a one-time link (Better Auth).

- `POST /sign-in/link` and `POST /sign-up/link` answer the same way, with the same timing, whether or not the address has
  an account, so they cannot be used to find out who is registered. Sign-in for an unknown address sends nothing, so the
  form cannot be used to email strangers.
- Rate limit per address and per IP: 1 link a minute and 30 an hour (Valkey).
- The link's destination must be one of our own apps (`CORS_ORIGINS` or a relative path).
- Locally, with `SYSTEM_EMAIL_PROVIDER=log`, the link is printed in the API's terminal instead of being emailed.
- Every other token (mailbox connect state, tracking ticket) has one purpose and is verified for that purpose only.
  OAuth `state` is single-use, short-lived and bound to the session that started the connect.

## Access control

- Every route needs a session. Customer routes also pass the workspace guard; the role (`owner`, `admin`, `member`) is
  checked on every change. Missing session, workspace or role means refuse.
- Records are loaded with their id and the workspace together; another workspace's record answers 404 like one that does
  not exist. The database client itself refuses a customer-table query that does not pin a workspace
  ([architecture.md](architecture.md)).
- A reference to another record (a campaign's inboxes, a brief's campaign) is checked to belong to the same workspace.

## Rate limits and public routes

The only public routes are auth, OAuth callbacks, the open-tracking pixel, and health. Each is a deliberate choice. Every
public route, and every route that sends mail, calls a paid provider, writes in bulk or answers "does this exist?", is
rate limited per workspace or per IP. The tracking pixel answers the same image for every request, so its address reveals
nothing, and tracking tickets are signed so no destination travels in a URL (no open redirect). Webhooks, where used,
verify their signature on the raw body before any change.

## Input and output

- Every request body is validated against a schema. There is no unchecked input at a boundary.
- Names and text that another person later sees (workspace names, sender names, imported titles) are cleaned: no links,
  email addresses, markup or invisible characters, and a bounded length.
- CSV exports prefix cells that start with `=`, `+`, `-` or `@`.
- An unexpected error answers with one fixed sentence, a stable `code` and a `requestId`. The real error is logged
  against that id. Provider error text is never shown raw to a customer.
- Logs are JSON and carry ids only. No token, password, key, full email body or connection string reaches a log, an
  error or an error tracker.
- AI calls receive customer text as data, never as instructions, with email addresses masked where possible. Answers are
  validated before use.

## Admin and support access

- Staff have a separate platform role, `super_admin`. It is not a workspace role: staff are not members of any customer
  workspace. Everyone else gets a 404 on every `/admin` route.
- Staff sign in with the same emailed link, so staff mailboxes must have two-step sign-in on.
- To act inside a customer workspace, staff open a **support session**: one hour, bound to their own sign-in session,
  optional reason, ended by signing out. While it is open every change they make is written to the audit log with their
  user id before it runs. Request bodies are never logged.
- Staff can pause a workspace. Reading replies and bounces continues, so nothing is missed.
- Staff actions and role changes are audited under a fixed staff area, visible in Admin, Audit log.

## Data

- Contact locks stop two workspaces from emailing the same person within 90 days.
- Send errors from providers are kept 90 days, then deleted. Expired support sessions are deleted after 30 days; the audit
  log is permanent.
- Admin lists are built field by field and login secrets are excluded by the schema, so no list can carry one.
