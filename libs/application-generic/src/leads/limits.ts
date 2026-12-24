// Do-not-contact and lead import numbers (docs/contacts.md). Never inline these elsewhere.

const MINUTE_SECONDS = 60;

// One request may add this many websites or addresses; a bigger list is split by the customer, like a CSV.
export const DO_NOT_CONTACT_VALUES_PER_REQUEST_MAX = 5000;
// Bulk writes to do not contact per workspace in a window: a person adds a handful; a loop adds hundreds.
export const DO_NOT_CONTACT_ADDS_PER_WINDOW = 60;
export const DO_NOT_CONTACT_WINDOW_SECONDS = 15 * MINUTE_SECONDS;
// Close matches shown under a check.
export const DO_NOT_CONTACT_SIMILAR_MAX = 8;
// A close-match search needs at least this much to go on, or it would list everything.
export const DO_NOT_CONTACT_STEM_MIN_CHARS = 2;
// The one list for entries typed in.
export const DO_NOT_CONTACT_HAND_LIST_NAME = 'Added by hand';
export const DO_NOT_CONTACT_LIST_NAME_MAX = 80;

// A CSV of people added to a campaign: a person does a few a quarter hour; a loop does hundreds.
export const LEAD_IMPORTS_PER_WINDOW = 30;
export const LEAD_IMPORT_WINDOW_SECONDS = 15 * MINUTE_SECONDS;
