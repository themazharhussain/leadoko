/** The database a connection URL points at, for scripts to show before they change anything. Never the password. */
export function databaseName(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname.replace(/^\//, '') || '(none)'} on ${parsed.hostname}`;
  } catch {
    return '(unreadable DATABASE_URL)';
  }
}
