// Campaign names are unique within a workspace, ignoring case and extra spaces, among campaigns not deleted
// (docs/campaigns.md, Names). The database holds it with a unique index on `nameKey`; this is the rule it uses.

/** How a name is compared: "Dorset  Salons" and "dorset salons" are the same campaign name. */
export function nameKeyOf(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The name a new campaign gets when Leadoko chose it: as given when free, else the first free "Name (2)",
 * "Name (3)" and so on. The customer never chose it, so a clash is solved quietly rather than shown as an error.
 */
export function firstFreeName(name: string, takenKeys: ReadonlySet<string>): string {
  if (!takenKeys.has(nameKeyOf(name))) return name;
  for (let number = 2; ; number += 1) {
    const candidate = `${name} (${number})`;
    if (!takenKeys.has(nameKeyOf(candidate))) return candidate;
  }
}
