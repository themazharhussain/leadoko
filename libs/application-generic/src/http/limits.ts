// Public route numbers (docs/connect.md, docs/deploy.md). Never inline these elsewhere.

const MINUTE_SECONDS = 60;

// The pages a provider redirects a browser to, and the uptime check: generous for people behind one shared office
// address, far too few for a flood.
export const PUBLIC_ROUTE_MAX_PER_MINUTE = 120;
export const PUBLIC_ROUTE_WINDOW_SECONDS = MINUTE_SECONDS;
