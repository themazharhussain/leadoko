// The numbers behind the health brakes (docs/outreach.md, Health), each with the reason it is what it is. Never inline these.

// Bounces over 30 days, judged from 100 sent: 5% quarantines the mailbox for 7 days (no sending), 10% blocks it for
// 30. When a hold lifts, 72 hours at half volume (re-entry probation) first.
export const BRAKE_BOUNCE_WINDOW_DAYS = 30;
export const BRAKE_BOUNCE_MIN_SAMPLE = 100;
export const BRAKE_BOUNCE_QUARANTINE_RATE = 0.05;
export const BRAKE_BOUNCE_BLOCK_RATE = 0.1;
export const BRAKE_QUARANTINE_DAYS = 7;
export const BRAKE_BLOCK_DAYS = 30;
export const BRAKE_REST_HOURS = 72;
// A throttled mailbox sends at half volume.
export const COLD_THROTTLED_FACTOR = 0.5;
// A sending domain whose SPF or DMARC has been failing this long stops sending from every mailbox on it
// (docs/connect.md, DNS gate). A DNS lookup error is "unknown" and never starts the clock.
export const BRAKE_DNS_GRACE_HOURS = 72;
// The short window the mailbox pages show sent, bounces and replies over.
export const BRAKE_WINDOW_DAYS = 7;
