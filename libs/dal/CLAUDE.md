# @leadoko/dal: the database layer

PostgreSQL 18 through Prisma 7 (`prisma-client` generator, `@prisma/adapter-pg`). The schema is
`prisma/schema.prisma`; the generated client is `src/generated/prisma` (git-ignored, made by `pnpm install` and by
`typecheck`/`build`).

## Using it from the backend

- Inject the client: `constructor(@Inject(DB) private readonly db: Db) {}` with
  `import { DB, type Db } from '@leadoko/dal/db'`. `DbModule` (application-generic `db/db.module.ts`) is global.
- Row types come from the same import: `import type { Mailbox, Lead, Prisma } from '@leadoko/dal/db'`. The const lists
  and unions in the old `*.schema.ts` files (`MAILBOX_STATUSES`, `LeadStatus`) are still the source for enum-like
  values. Columns are plain `text`, so cast when narrowing: `lead.status as LeadStatus`.
- Ids are UUIDv7 strings, made by Prisma on create. `newId()` (`@leadoko/dal/ids`) makes one ahead of time; `isId()`
  checks one. An id from a request goes through `idParam()` (route param) or `idSchema` (body, query, job payload)
  in `http/parse-body.ts` first: Postgres refuses a malformed uuid with an error, which must be a 404 instead.
- Ids sort by creation time, so `orderBy: { id: 'desc' }` is "newest first", and `http/paging.ts` pages by id.

## The tenancy guard

Every model with a `workspaceId` (list in `src/tenancy.ts`) refuses a query whose `where` does not pin one workspace
(`workspaceId: someId`), and a create without `workspaceId`. So:

- `findUnique({ where: { id } })` on a workspace model is refused: use `findFirst({ where: { id, workspaceId } })`,
  or `findUnique({ where: { id, workspaceId } })`.
- `update`/`delete` by id: `updateMany({ where: { id, workspaceId }, data })` (returns `{ count }`, never throws when
  nothing matched), or `update({ where: { id, workspaceId }, data })` (throws P2025 when nothing matched).
- Upsert by a compound unique: `upsert({ where: { workspaceId_email: { workspaceId, email }, workspaceId }, ... })`.
  The extra top-level `workspaceId` is for the guard.
- Work that truly spans workspaces runs inside `acrossWorkspaces('reason', () => ...)` from `db/tenancy.ts`.
- Raw SQL (`$queryRaw`, `$executeRaw`, `mergeJson`) skips the guard: on a workspace table it must filter by
  `"workspaceId" = ${id}::uuid`, or run inside `acrossWorkspaces`.

## Shapes

- Absent values are `null`, never `undefined`. `x ?? fallback` works for both; `x === undefined` does not. Where a
  reply used to leave a field out, map `null` to `undefined` (`value ?? undefined`) so the API answers the same.
- Nested objects the code reads and writes whole are `jsonb`, typed via `src/json-types.ts`. Dates inside them come
  back as `Date` (`src/json-dates.ts`). Writing a jsonb column replaces the whole value: `{ sync: { ...mailbox.sync,
  imapUidNext: 4 } }`.
- To change some keys of a jsonb column atomically (two writers, or a condition on the same row), use
  `mergeJson(db, { table: 'mailboxes', column: 'sync', set: { gmailHistoryId }, unset: ['imapUidNext'], where: Prisma.sql`...` })`,
  with `jsonText('sync', 'gmailHistoryId')` for a condition on one key. It returns the number of rows changed.
- To clear a nullable jsonb column write `Prisma.DbNull`. Filter "is set" with `NOT: { col: { equals: Prisma.AnyNull } }`
  and "is empty" with `{ col: { equals: Prisma.AnyNull } }`. One key: `{ col: { path: ['key'], equals: value } }`.
- A mailbox's `secretSealed` is omitted from every query unless it asks: `omit: { secretSealed: false }`.
- A mailbox's lease is two columns, `leaseNode` and `leaseUntil` (MongoDB had `lease: { node, until }`).
- `String[]` columns (`blocklists`, `mailboxIds`, `references`, `openingLines`) take `{ push: value }`, `{ has: value }`,
  `{ hasSome: [...] }`.

## MongoDB to Prisma

| MongoDB                                                               | Prisma                                                                       |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `_id`, `String(doc._id)`, `a.equals(b)`                               | `id`, `row.id`, `a === b`                                                    |
| `find(filter).sort().limit().lean()`                                  | `findMany({ where, orderBy, take })`                                         |
| `findOne`, `findById`                                                 | `findFirst({ where })`, `findUnique` on shared models                        |
| `countDocuments`, `exists`                                            | `count`, `findFirst({ select: { id: true } }) !== null`                      |
| `$in`, `$nin`, `$ne`, `$gt`...                                        | `in`, `notIn`, `not`, `gt`...; `$or` is `OR: [...]`                          |
| `{ field: { $exists: false } }` (top-level)                           | `{ field: null }`                                                            |
| `$set`, `$unset`                                                      | `data: { field: value }`, `data: { field: null }` (`Prisma.DbNull` for json) |
| `$inc`                                                                | `{ field: { increment: n } }`                                                |
| `updateOne(filter, update)` + `matchedCount`                          | `updateMany({ where, data })` + `count`                                      |
| `findOneAndUpdate(..., { returnDocument: 'after' })` with a condition | `updateManyAndReturn({ where, data })` then `[0]`                            |
| `findOneAndUpdate` returning the old document                         | read with `findFirst`, then `updateMany` with the same condition             |
| upsert with `$setOnInsert`                                            | `upsert({ where, create, update: {} })`; a race may still throw P2002        |
| `insertMany(..., { ordered: false })` skipping duplicates             | `createMany({ data, skipDuplicates: true })`                                 |
| error code 11000                                                      | `isUniqueViolation(error)` (P2002) from `@leadoko/dal/db`                    |
| `distinct`                                                            | `findMany({ distinct: ['field'], select: { field: true } })`                 |
| `aggregate([$match, $group])`                                         | `groupBy({ by, where, _count, _sum })`, or `$queryRaw` for anything more     |
| regex search                                                          | `containsText(text)` / `startsWithText(text)` from `http/paging.ts`          |
| TTL index                                                             | the worker's cleanup job deletes expired rows                                |

`$queryRaw` is a tagged template, so values are parameters, never pasted into the SQL. Table names are the `@@map`
names (`"mailboxes"`); column names are the camelCase field names, quoted (`"workspaceId"`); compare a uuid column with
`${id}::uuid`. Counts come back as `bigint`: wrap them in `Number()`.

There are no multi-row transactions (apps/api/CLAUDE.md, Code Style): reserve first with a unique key, then one atomic
conditional update.

## Migrations

`prisma/migrations` holds every schema change, made with
`pnpm --filter @leadoko/dal db:migrate:create <what_it_does>` against your own local database, reviewed, and
committed. A deploy runs `db:migrate:deploy` before the new release starts. A change to existing data is SQL in a
migration too. The deploy rules in apps/api/CLAUDE.md (add before you remove) apply to columns as they did to fields.
