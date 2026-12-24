# Leadoko: Frontend

Rules for the three web apps (`apps/web`, `apps/customer`, `apps/admin`) and their shared kit (`libs/ui`).

Next.js 16.4 (App Router, Turbopack, Cache Components) · React 19 · TypeScript ·
Tailwind CSS 4.3 · TanStack Query 5 · motion · zod · Biome. Fonts: Geist (body, interface and
the tight bold display headlines, `font-display`), Geist Mono (small uppercase labels, numbers, ids, kbd-style hints, code-like details).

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
| Customer dashboard | `apps/customer` | 3001 | `(auth)` `(workspace)`  | `campaigns` `contacts` `mailboxes` `settings`... |
| Admin dashboard    | `apps/admin`    | 3002 | `admin`                 | `workspaces` `mailboxes` `credits` `jobs`...     |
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
- **Dark, minimal, developer-flavoured.** Near-black zinc neutrals (dark: canvas `#09090B`, panel `#111113`, raised
  `#18181B`, line `#27272A`, muted `#A1A1AA`; light mode is the same neutrals inverted), hairline 1px borders instead of
  shadows (only floating windows get `shadow-lift`), radii 6px for controls and 10px for cards (set in `@theme`), and one
  accent: Leadoko violet, used sparingly (primary buttons, active nav, focus rings, key numbers).
  Utilities: `font-display` (tight bold Geist), `eyebrow` (mono uppercase label), `bg-grid` (faint grid
  that fades at the edges), `glow-violet` (soft violet glow).
- **The website is dark from top to bottom.** `ThemeProvider forced="dark"` pins it. The hero is near-black with `bg-grid` and a
  `glow-violet` behind the headline, a mono eyebrow, one `primary` and one `outline` button. Product facts are shown as
  terminal/config panels (`apps/web/src/components/home/Terminal.tsx`), never decorative cards. Headlines use `font-display`
  with at most one violet accent word. Buttons: `primary` (faint violet glow), `outline`; `light` / `glass` for always-dark bands.
  The dashboards keep `solid` / `ghost` / `dark`. Sizes are compact: `sm` 32px, `md` 36px, `lg` 44px.
- **The dashboards default to dark** (light is one click away). Sidebar 232px on `bg-side`, 13px labels, mono uppercase section
  titles, active item with a violet left indicator and soft fill; compact top bar with a mono breadcrumb and the theme toggle.
  Tables have 36-40px rows, a sticky mono header and hairline separators; `StatusTag` is a small outlined pill; KPI numbers
  are mono; drawers and modals sit on `bg-raised` with a hairline border.
- **Motion lives in `apps/web/src/components/motion/`** (`Reveal`, `RevealGroup`, `Float`, `CountUp`, `useSeen`). Animate only
  transform and opacity, play once on scroll, and show everything at once with `prefers-reduced-motion`.
- **Every path from `ROUTES`**, every number/date/price from `utils/format.ts`.
- **No em dashes in UI copy.** Plain English, written for people who aren't
  marketers.
- `type` not `interface`. Default-export components, named exports for the rest.
- Theme is `data-mode` on `<html>` (next-themes, key `lo_mode`, dark default).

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
- **Every list page is the same shape:** `PageTitle` → `ListToolbar` → `PagedTable` (the table card with its
  `Pager` as the footer row) → `Drawer` for detail. Use that pattern; don't invent a new one.
- **Filters are chips, not pills.** `ListToolbar` holds the search box, one `FacetedFilter` per filter and a Reset link
  that shows while anything is set. A `FacetedFilter` is a dashed "+ Status" chip until a choice is made, then a solid
  chip showing it with a cross; it opens a checklist (`searchable` for long ones). Each chip maps onto exactly one query
  param the API already accepts (check the route's zod query schema before adding one); `withFilterCounts` adds the
  counts the API sends. `SegmentedControl` stays for switching a view or a period, not for filtering a list.
- **App shell.** `DashboardShell` has the logo, a `WorkspaceSwitcher` chip (where you are, with a short menu), the nav
  as titled sections (`SidebarNav` `sections` with `title`), and `SidebarAccount` at the foot (a menu that opens
  upwards with the account's links and the theme). The top bar shows the page trail. `Popover` is the one floating
  panel; build menus on it, not a new one.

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
- Share image: `apps/web/src/app/opengraph-image.tsx` (Geist font file in `apps/web/src/app/_og/`). Structured data:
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
