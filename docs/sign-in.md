# Sign-in And Sign-up Links

Leadoko has no passwords. A person types their email on the sign-in or sign-up page and we email them a link.
Code: `libs/application-generic/src/auth/sign-in-links.controller.ts`, `sign-in-links.service.ts`, `link-email.ts`, `link-rate-limit.ts`.

## Routes

Both are public (asking for a link is how a person without a session gets one) and answer `200 { "status": true }`.

| Route                       | Body                           | From             |
| --------------------------- | ------------------------------ | ---------------- |
| `POST /api/v1/sign-in/link` | `{ email, callbackURL }`       | the sign-in page |
| `POST /api/v1/sign-up/link` | `{ name, email, callbackURL }` | the sign-up page |

`callbackURL` is where the link lands once opened. It must be on our app (`CORS_ORIGINS`, or a relative path), by
Better Auth's own check; anything else is `400 INVALID_CALLBACK_URL`. A body that does not validate is
`400 VALIDATION_FAILED`. Neither depends on whether the address has an account.

Better Auth's own `POST /api/v1/auth/sign-in/magic-link` is closed (404). Opening the emailed link is still Better
Auth's `GET /api/v1/auth/magic-link/verify`, which mints the session.

## Which email goes out

| Page    | Has an account? | Email                                                                                                                                                |
| ------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in | yes             | "Your Leadoko sign-in link"                                                                                                                          |
| Sign in | no              | Nothing (decided 5 Nov 2026), so the form can never be used to email strangers. The page says "If there's an account…" and offers Start a free trial |
| Sign up | no              | "Your Leadoko sign-in link"; opening it creates the account (with the typed name) and its first workspace                                            |
| Sign up | yes             | "You already have a Leadoko account", with a link that signs in to it. The typed name is not applied                                                 |

The address is trimmed and lower-cased, as Better Auth stores it. The link cases go through Better Auth's
`signInMagicLink`, with our choice in `metadata`, which Better Auth hands to `sendMagicLink` (`auth.ts`).

## Nothing in the reply says which case ran

The reply is sent once the body, `callbackURL` and rate limit are checked. The account lookup and the email run
after it, so the reply's content and timing are the same whether or not the address has an account. A failure to
send is logged, never shown. On shutdown the api finishes any email it already promised.

## Rate limit

Per address and per IP: 1 link a minute and 30 an hour (Valkey; decided 5 Nov 2026), counted across both routes. Over the limit, no email
is sent and the reply is `429 SIGN_IN_LINKS_LIMITED`, "Too many links asked for. Try again in N minutes.", with N
the minutes left in the longest window passed (decided 3 Nov 2026: a silent limit left people waiting for an email that never
came). The limit counts every request, account or not, so this says nothing about whether an account exists. The
IP is found by Better Auth's rules (a single `X-Forwarded-For` value from our reverse proxy); when there is none,
only the address limit applies.
