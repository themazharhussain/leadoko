// Public route numbers (docs/sending.md, docs/deploy.md). Never inline these elsewhere.

const MINUTE_SECONDS = 60;

// The pages a provider redirects a browser to, and the uptime check: generous for people behind one shared office
// address, far too few for a flood.
export const PUBLIC_ROUTE_MAX_PER_MINUTE = 120;
export const PUBLIC_ROUTE_WINDOW_SECONDS = MINUTE_SECONDS;

// A backstop on every route, whatever its own limits: far above what the apps do, far below a flood. Counted per
// address (before sign-in is checked, so failed attempts count too) and per signed-in person.
export const API_MAX_PER_IP_PER_MINUTE = 1500;
export const API_MAX_PER_PERSON_PER_MINUTE = 600;
