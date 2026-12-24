/**
 * The ONE HTTP client. Every service calls `apiRequest`; never write another
 * fetch wrapper.
 *
 * - Base URL is NEXT_PUBLIC_API_BASE_URL verbatim, e.g. http://localhost:3001/api/v1.
 *   Sign-in lives under it too (`/auth/...`).
 * - Auth rides in an HttpOnly session cookie set by the API (`credentials: 'include'`),
 *   so no token is ever readable from JavaScript.
 * - Workspace requests carry `x-workspace-id`, added here and never at a call
 *   site. The customer dashboard sets it from /me (`setActiveWorkspace`).
 * - A failed request throws `ApiError`, whose `message` IS the backend's
 *   user-facing sentence. Show it as-is; branch on `status`, never on the text.
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';

const NETWORK_ERROR = 'We can’t reach Leadoko right now. Please try again in a moment.';
const TIMEOUT_ERROR = 'This is taking too long. Please try again.';
// A call the server has not answered in this long is given up, so nobody waits on a spinner for minutes.
const REQUEST_TIMEOUT_MS = 30_000;
const PARSE_ERROR = 'Something went wrong. Please try again.';

export class ApiError extends Error {
  readonly status: number;
  /** The API's stable error code (e.g. MAILBOX_ALREADY_CONNECTED), for branching. Never shown. */
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** `text` for a file the API serves as plain text (a CSV download); JSON otherwise. */
  as?: 'json' | 'text';
};

type ErrorEnvelope = { message?: unknown; code?: unknown };

const WORKSPACE_HEADER = 'x-workspace-id';
let activeWorkspaceId: string | null = null;

/** The workspace every request acts on. Membership (or a support session) is checked by the API each time. */
export function setActiveWorkspace(workspaceId: string | null): void {
  activeWorkspaceId = workspaceId;
}

function requestHeaders(hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasBody) headers['Content-Type'] = 'application/json';
  if (activeWorkspaceId) headers[WORKSPACE_HEADER] = activeWorkspaceId;
  return headers;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, as = 'json' } = options;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      // The caller's own cancel (leaving the page) and our time limit, whichever comes first.
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
        : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      credentials: 'include',
      headers: requestHeaders(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') throw new ApiError(TIMEOUT_ERROR, 0, 'TIMEOUT');
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(NETWORK_ERROR, 0);
  }

  if (response.status === 204) return undefined as T;
  if (as === 'text' && response.ok) return (await response.text()) as T;

  const payload = await readJson(response);

  if (!response.ok) {
    const { message, code } = (payload as ErrorEnvelope | null) ?? {};
    throw new ApiError(
      typeof message === 'string' && message ? message : PARSE_ERROR,
      response.status,
      typeof code === 'string' ? code : undefined
    );
  }

  return payload as T;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    if (response.ok) throw new ApiError(PARSE_ERROR, response.status);
    return null;
  }
}

/** The message to show for anything a service throws. `fallback` names the action that failed. */
export function errorMessage(error: unknown, fallback: string): string {
  // A TypeError or DOMException is the browser's own wording ("Failed to fetch"), never ours to show.
  if (error instanceof TypeError || error instanceof DOMException) return fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}
