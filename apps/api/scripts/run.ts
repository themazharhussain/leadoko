import '@leadoko/application-generic/config/load-env';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Script: runs any script in this folder by name, so package.json never grows a line per script.
//   npm run script                              lists every script with its one-line description
//   npm run script -- make-super-admin a@b.com  runs scripts/make-super-admin.ts with the rest as its arguments
// A script is listed by its `// Script:` line. It runs from the build (dist/scripts), so run `npm run build` or
// `npm run dev` first.

const SOURCE_DIR = 'scripts';
const BUILT_DIR = 'dist/scripts';
const NAME = /^[a-z0-9-]+$/;
const NOT_RUNNABLE = new Set(['run']);

const print = (line: string) => process.stdout.write(`${line}\n`);
const [name, ...args] = process.argv.slice(2);

const scripts = await listScripts();

if (!name) {
  print('Usage: npm run script -- <name> [arguments]\n');
  const width = Math.max(...scripts.map((script) => script.name.length));
  for (const script of scripts) print(`  ${script.name.padEnd(width)}   ${script.about}`);
} else if (!NAME.test(name) || !scripts.some((script) => script.name === name)) {
  print(`No script called "${name}". Run \`npm run script\` to see them all.`);
  process.exitCode = 1;
} else {
  // The script reads its own arguments from process.argv, as if it had been started directly.
  const path = join(process.cwd(), BUILT_DIR, `${name}.js`);
  process.argv = [process.argv[0] ?? 'node', path, ...args];
  await import(path);
  // A script is done once its own code has finished; a queue or database connection left open must not keep it running.
  process.exit(process.exitCode ?? 0);
}

async function listScripts(): Promise<{ name: string; about: string }[]> {
  const files = (await readdir(SOURCE_DIR)).filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts'));
  const listed = await Promise.all(
    files.map(async (file) => {
      const source = await readFile(join(SOURCE_DIR, file), 'utf8');
      return { name: file.slice(0, -'.ts'.length), about: /^\/\/ Script: (.+)$/m.exec(source)?.[1] ?? '' };
    })
  );
  return listed.filter((script) => !NOT_RUNNABLE.has(script.name)).sort((a, b) => a.name.localeCompare(b.name));
}
