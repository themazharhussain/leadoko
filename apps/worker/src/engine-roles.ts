export const ENGINE_ROLES = ['scheduler', 'sender', 'worker'] as const;

export type EngineRole = (typeof ENGINE_ROLES)[number];

/** Checks ENGINE_ROLES. An unknown role is refused, since a typo would silently run nothing. */
export function parseEngineRoles(values: string[]): Set<EngineRole> {
  const roles = new Set<EngineRole>();
  for (const value of values) {
    if (!isEngineRole(value)) throw new Error(`Unknown engine role "${value}". Use: ${ENGINE_ROLES.join(', ')}`);
    roles.add(value);
  }
  if (roles.size === 0) throw new Error('ENGINE_ROLES is empty, so this engine would do nothing');
  return roles;
}

function isEngineRole(value: string): value is EngineRole {
  return (ENGINE_ROLES as readonly string[]).includes(value);
}
