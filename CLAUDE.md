# Leadoko

A pnpm + Nx monorepo. See [README.md](README.md) for the folder map and commands.

- Backend (`apps/api`, `apps/worker`, `libs/application-generic`, `libs/testing`): rules in `apps/api/CLAUDE.md`.
- Database (`libs/dal`: PostgreSQL schema, migrations, Prisma client): rules in `libs/dal/CLAUDE.md`.
- Frontend (`apps/web`, `apps/customer`, `apps/admin`, `libs/ui`): rules in `libs/ui/CLAUDE.md`.

Plain-English docs are in `docs/` (architecture, sending, leads, security, deploy).

Run commands from the repo root: `pnpm typecheck`, `pnpm lint`, `pnpm test`. Use `pnpm --filter <package> <script>`
for one package. Apps never import each other; shared code goes in a `libs/` package.

Commit and push only when asked.
