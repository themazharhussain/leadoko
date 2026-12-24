import { defineConfig } from 'prisma/config';

// The Prisma CLI (generate, migrate) reads DATABASE_URL; the apps connect through the pg adapter (src/db.ts).
// generate needs no database, so an unset URL only fails the commands that connect.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
