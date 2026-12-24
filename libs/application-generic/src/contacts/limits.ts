// Contact numbers (docs/contacts.md). Never inline these elsewhere.

const MINUTE_SECONDS = 60;

// Imports and downloads per workspace in a window: a person does a few; a loop does hundreds.
export const CONTACT_IMPORTS_PER_WINDOW = 30;
export const CONTACT_EXPORTS_PER_WINDOW = 10;
export const CONTACT_WINDOW_SECONDS = 15 * MINUTE_SECONDS;
// A download holds at most this many people; a bigger workspace narrows the filter first.
export const CONTACT_EXPORT_MAX_ROWS = 10_000;
// A dropped spreadsheet, sent whole so its names, titles and companies are kept. Under the api's 1 MB request limit,
// and far more than CSV_MAX_ROWS (5,000) people need.
export const CONTACT_CSV_MAX_CHARS = 900_000;
// One pasted or dropped line: an address or a website, never a paragraph.
export const CONTACT_LINE_MAX_CHARS = 320;
