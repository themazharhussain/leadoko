// Leadoko's own staff role, on the Better Auth user. Separate from workspace roles (owner, admin, member): a
// super_admin is never a workspace member by virtue of this role (docs/security.md).
export const PLATFORM_ROLES = ['user', 'super_admin'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];
