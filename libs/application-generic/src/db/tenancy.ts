// The guard itself lives with the database client (libs/dal/src/tenancy.ts); this file re-exports it for the
// library's own imports.
export { acrossWorkspaces } from '@leadoko/dal/tenancy';
