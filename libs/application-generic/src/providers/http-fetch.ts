// The fetch every provider client uses, behind a token so a test hands in a scripted one and nothing is ever
// called for real. Plain fetch: a wrapper would add nothing (CLAUDE.md, Libraries).

export const HTTP_FETCH = Symbol('HTTP_FETCH');

export type HttpFetch = typeof fetch;

export const realFetch: HttpFetch = (input, init) => fetch(input, init);
