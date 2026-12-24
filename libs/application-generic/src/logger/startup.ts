// Startup runs before the JSON logger exists (Nest holds logs back until the app is built), so these lines go
// straight to the terminal. Without them a database that cannot be reached looks exactly like a hang.

const print = (stream: NodeJS.WriteStream, line: string) => stream.write(`[leadoko] ${line}\n`);

/** Runs an app's startup, saying what it is doing and stopping with a clear reason if it fails. */
export async function runStartup(app: 'api' | 'engine', start: () => Promise<string>): Promise<void> {
  print(process.stdout, `Starting ${app}, connecting to PostgreSQL and Valkey...`);
  try {
    print(process.stdout, await start());
  } catch (error) {
    print(process.stderr, `${app} failed to start: ${errorMessage(error)}`);
    const hint = startupHint(error);
    if (hint) print(process.stderr, hint);
    process.exit(1);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function startupHint(error: unknown): string | undefined {
  const text = `${errorMessage(error)} ${error instanceof Error ? error.name : ''}`;
  if (/DatabaseNotReachable|DatabaseDoesNotExist|DatabaseAccessDenied|ECONNREFUSED.*:5432|P100[0-3]/i.test(text)) {
    return 'PostgreSQL did not answer or refused us. Check it is running and DATABASE_URL in .env.local.';
  }
  if (/ECONNREFUSED.*63\d\d|redis|valkey/i.test(text)) {
    return 'Valkey did not answer. Check it is running (systemctl status valkey-server) and VALKEY_URL.';
  }
  if (/Invalid configuration/.test(text)) return 'Fix the settings listed above in .env.local.';
  if (/EADDRINUSE/.test(text)) return 'The port is already in use: another copy is probably still running.';
  return undefined;
}
