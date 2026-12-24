# Leadoko: Frontend

Rules for the three web apps (`apps/web`, `apps/customer`, `apps/admin`) and their shared kit (`libs/ui`).

Next.js 16.4 (App Router, Turbopack, Cache Components) · React 19 · TypeScript ·
Tailwind CSS 4.3 · TanStack Query 5 · motion · zod · Biome. Fonts: Fraunces
(website display headlines, its italic for one accent word), Geist (body and interface),
Geist Mono (numbers).

Leadoko is cold email software for small teams: connect your own inboxes, say who you
want to reach, and it finds them, sends the campaign and follow-ups, and shows the interested replies. Built to grow: readable,
small pieces, no repetition, secure by default.

## Verify changes with

From the repo root:

```bash
pnpm typecheck    # every app and library
pnpm lint         # Biome: lint + format + import order
```

`pnpm lint:fix` applies safe fixes. Biome is the only formatter and linter.
Do not run `next dev` or `next build` if a developer's own server may be running.

## Three apps and one kit

The frontend is three Next.js apps that share one kit:

| App                | Folder          | Port | Routes                  | Component areas                                  |
| ------------------ | --------------- | ---- | ----------------------- | ------------------------------------------------ |
| Website            | `apps/web`      | 3000 | `(marketing)` `(legal)` | `home` `motion` `legal`                          |
| Customer dashboard | `apps/customer` | 3002 | `(auth)` `(workspace)`  | `campaigns` `contacts` `mailboxes` `settings`... |
| Admin dashboard    | `apps/admin`    | 3003 | `admin`                 | `workspaces` `mailboxes` `credits` `jobs`...     |
| Shared kit         | `libs/ui`       |      |                         | `auth` and everything below                      |

Every app has the same folders under `src/`; there is no `features/` folder:

```
apps/<app>/src/app/                  Routes ONLY. Thin page.tsx files that compose components.
apps/<app>/src/components/<area>/    One folder per area (campaigns, mailboxes...), with that area's own hooks.
apps/<app>/src/components/layout/    The app's shell: sidebar, page frame, banners.
apps/<app>/src/components/*.tsx      Pieces several areas of the app reuse.
apps/<app>/src/api/                  API calls (*Api.ts), query keys, example data.
apps/<app>/src/hooks/                Hooks several areas use (session, lists).
apps/<app>/src/types/                The app's API types.
apps/<app>/src/utils/ src/constants/ Pure helpers and fixed values.
libs/ui/src/components/ui/           Shared UI kit. One Button, one Input, one Table, one Pager.
libs/ui/src/components/icons/        Every icon, exported from index.ts.
libs/ui/src/components/layout        Container, SiteHeader, SiteFooter.
libs/ui/src/auth/                    Sign in, sign up, session hooks, sign out: used by every app.
libs/ui/src/hooks/                   Shared hooks.
libs/ui/src/utils/                   Pure helpers. apiClient, format, validation, toast.
libs/ui/src/constants/               routes, site facts, pricing.
libs/ui/src/styles/                  globals.css (design tokens) and fonts.
```

- Apps import the kit as `@leadoko/ui/...` (a tsconfig path); inside the kit, files import each other with relative
  paths. An app's own code is `@/...`.
- **Apps never import each other**: an app folder simply can't reach another. Needed by two apps ⇒ it moves into
  `libs/ui`, made generic. Never copy it into the second app.
- **The kit never imports an app.** It knows nothing about any area.
- Each app owns its query keys (`workspaceKeys`, `adminKeys`), its types and its example data.
- One sign-in page, in the customer app (`/login`). Staff who sign in there are sent on to the admin app. The session
  cookie is shared: locally all three run on localhost; in production the API sets it on the parent domain
  (`AUTH_COOKIE_DOMAIN`).
- **Links between apps.** Every path is in `ROUTES` (`libs/ui/src/constants/routes.ts`), tagged with the app that
  owns it. A path in the same app stays relative; a path in another app becomes a full URL from
  `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CUSTOMER_URL` or `NEXT_PUBLIC_ADMIN_URL`. Each app's `next.config.ts` sets
  `NEXT_PUBLIC_LEADOKO_APP` so the kit knows which app it is in.
- Each dashboard has its own layout and route guard. Guards are convenience; the API checks roles on every request.

## Rules

- **One of everything.** Before writing a component, search. Add a prop or a
  variant; never fork (`ButtonV2`).
- **Small.** A component past ~150 lines or a function past ~40 is doing two
  jobs. Files stay under 300 lines.
- **Tokens, not values.** Colours come from `libs/ui/src/styles/globals.css` (`bg-panel`,
  `text-muted`, `border-line`, `text-brand`). No raw hex in components. Brand violet
  (`brand`, `brand-strong`, `brand-soft`) is the main action and "Interested"; `ok` mint is done/verified, `warn` amber needs a look,
  `danger` red is errors.
- **The website is a dark hero on a light page.** `apps/web` opens on the `bg-hero` gradient (deep indigo to a violet glow);
  everything after it sits on `bg-canvas`. A part that is always dark gets `data-mode="dark"`, and one that is always light
  inside it gets `data-mode="light"`; every token inside follows. Big headlines use `font-serif-display` with one `<em>`
  accent word. Buttons on the site are round pills: `primary`, `outline`, and `light` / `glass` on dark. The dashboards keep
  `solid` / `ghost` / `dark`.
- **Motion lives in `apps/web/src/components/motion/`** (`Reveal`, `RevealGroup`, `Float`, `CountUp`, `useSeen`). Animate only
  transform and opacity, play once on scroll, and show everything at once with `prefers-reduced-motion`.
- **Every path from `ROUTES`**, every number/date/price from `utils/format.ts`.
- **No em dashes in UI copy.** Plain English, written for people who aren't
  marketers.
- `type` not `interface`. Default-export components, named exports for the rest.
- Theme is `data-mode` on `<html>` (next-themes, key `lo_mode`, light default).

## Reusable components

Repeated markup is a missing component. Write the piece once, then compose it.

- **Second copy ⇒ extract.** The moment the same JSX, class string or hook logic
  is about to appear twice, make it a component or hook and use it in both places.
- **Build from the kit.** Pages are made of `components/ui` pieces (`Button`,
  `Input`, `Panel`, `Table`, `Pager`, `Tabs`, `Drawer`, `Modal`, `StatusTag`,
  `EmptyState`), never hand-styled `<button>`/`<table>` elements.
- **Variants, not copies.** Different look ⇒ a `variant`/`size` prop on the one
  component (`<Button variant="quiet">`), with class lists kept in its
  `*Styles.ts` file.
- **Composition over configuration.** Pass `children` or a small render prop
  (`renderRow`, `actions`) instead of growing a prop for every case. A component
  with more than ~8 props is doing two jobs: split it.
- **Generic shared pieces.** A kit component takes plain data and callbacks
  (`rows`, `columns`, `onSelect`), never a Campaign or a Mailbox type. The area
  maps its data onto the generic piece.
- **Logic in hooks.** Fetching, paging, selection, debounced search and form
  state live in hooks (`usePagedList`, `useSelection`, `useDebouncedValue`,
  `useFormState`) so components only render.
- **Every list page is the same shape:** `PageTitle` → filters → `Table` with
  `Pager` → `Drawer` for detail. Use that pattern; don't invent a new one.

## Data

- **`utils/apiClient.ts` is the only HTTP client.** Base URL is
  `NEXT_PUBLIC_API_BASE_URL` verbatim (includes the version path). Auth is an
  HttpOnly session cookie (`credentials: 'include'`); no token is ever readable
  from JavaScript.
- **Until the API exists**, every service answers from in-memory example data
  via `fromApiOr(api, example)` (`utils/fromApiOr.ts`). Each call site has
  `// TODO: Apply api here`. When an endpoint lands, confirm its path and delete
  the example branch; when all have, delete `src/api/example*`.
- Reads use React Query hooks; `workspaceKeys` is the key
  registry. Every mutation goes through `useAction` (success toast + refetch,
  or the API's own error message, UI left as it was).
- Money from the API is in minor units (cents), always US dollars; show it with
  `formatMoney`. Dates are ISO strings; show them with `formatShortDate` /
  `formatDateTime`.
- Lists that can grow (mailboxes, domains, campaigns, replies, contacts) are
  searched, filtered and paged **on the server**. Never load a whole list into
  the browser, and never loop `fetchNextPage` until a list is complete.
- A list request always sends `limit` (at most 100) and `cursor`, and the API
  answers `{ items, nextCursor }`. One shared hook does this (`usePagedList`):
  it keeps the cursors seen so Previous works, and goes back to page 1 when a
  filter or search changes. Search waits for a pause in typing.
- A bulk action on "all matching" sends the filter to the API, never a list of
  every id.

## Errors

The API's `message` IS the copy: show it, never replace it, never show a status
code, stack, URL or raw body. Frontend-written messages only for: network down,
unparseable response, and a per-action fallback that names the action.

## Security

- Only `NEXT_PUBLIC_*` vars reach the browser. Never put a secret in one; the
  Stripe **publishable** key is the only key that belongs here.
- Accounts have no password: sign up is name + email, sign in is an emailed
  link, mailboxes connect through Google / Microsoft sign-in on the API.
- If card capture comes back, card details only ever go into Stripe Elements.
  Never build our own card inputs.
- Never `dangerouslySetInnerHTML` with user or API text. Template previews render
  filled tags as React text.
- Security headers and the Content-Security-Policy live in each app's `next.config.ts`. Any
  new third party (analytics, chat widget) must be added to the CSP there.
- Route guards are convenience only. The API is the security boundary.

## SEO

- Every public page exports `metadata = pageMetadata({ title, description, path })`
  from `utils/seo.ts` (title, description, canonical, share card). Add
  `index: false` for pages that shouldn't be searched. The app layout is
  already noindex.
- `NEXT_PUBLIC_SITE_URL` is the base for canonicals, the sitemap, robots.txt and
  share images. Set it per environment.
- A new public page also goes in `apps/web/src/app/sitemap.ts`. The dashboards' `robots.ts` keep search engines
  out of the whole app.
- Share image: `apps/web/src/app/opengraph-image.tsx` (fonts in `apps/web/src/app/_og/`). Structured data:
  `components/seo/JsonLd.tsx`, home data in `apps/web/src/utils/structuredData.ts`.

## Cache Components gotchas

- No bare `new Date()` / `Math.random()` in a server component: use a client
  component or `'use cache'` + `cacheLife` (see `CopyrightYear`).
- Reading `params` or `searchParams` must sit behind `<Suspense>` (see
  `apps/customer/src/app/(workspace)/campaigns/[campaignId]/page.tsx`).
- Nonce-based CSP is incompatible with the static shell, hence the header CSP.

## Commits

`type(scope): imperative description`, e.g. `feat(campaigns): pause from the
list`. Types: feat / fix / refactor / chore / docs / style / test / ci.
