import { createInterface } from 'node:readline/promises';

/**
 * The one question every database script asks before it writes: the person types "yes", or nothing changes.
 * `--yes` answers for them, for running a script from another tool; without a terminal and without it, the answer is no.
 */
export async function askToContinue(question: string): Promise<boolean> {
  if (process.argv.includes('--yes')) return true;
  if (!process.stdin.isTTY) {
    process.stdout.write('No terminal to ask in, so nothing was changed. Add --yes to run without asking.\n');
    return false;
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question(`${question}\nType "yes" to continue: `);
    return answer.trim().toLowerCase() === 'yes';
  } finally {
    prompt.close();
  }
}
