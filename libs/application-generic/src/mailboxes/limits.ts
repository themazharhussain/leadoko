// Mailbox connection numbers (docs/connect.md). Never inline these elsewhere.

const HOUR_SECONDS = 60 * 60;

// Every connect attempt opens a connection to a mail server the customer names, so each workspace and each address
// gets this many an hour: plenty for a person fixing a typo, too few to use us as a port scanner.
export const CONNECT_ATTEMPTS_PER_HOUR = 30;
// A CSV import tests up to 500 inboxes at once, so it gets a much smaller allowance.
export const IMPORTS_PER_HOUR = 3;
// Asking who hosts an address looks up its domain in DNS, so it is counted too, but far more freely than a connect.
export const HOST_LOOKUPS_PER_HOUR = 120;
export const CONNECT_WINDOW_SECONDS = HOUR_SECONDS;
