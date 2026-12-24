/**
 * Runs Biome over just the staged files on every commit (see .husky/pre-commit). One config for the whole monorepo.
 *
 * `--diagnostic-level=error` means a commit is blocked only by errors. Warnings
 * are shown but don't stop you. Files excluded in biome.json are skipped, which
 * is what --no-errors-on-unmatched allows.
 */
export default {
  '**/*.{ts,tsx,js,jsx,mjs,json,css}': (files) =>
    files.length === 0
      ? []
      : [`biome check --write --no-errors-on-unmatched --diagnostic-level=error ${files.join(' ')}`],
};
