/** The provider refused the key itself (not a busy or failing service): an SDK error carries the HTTP status. */
export function isKeyRefusal(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return status === 401 || status === 403;
}
