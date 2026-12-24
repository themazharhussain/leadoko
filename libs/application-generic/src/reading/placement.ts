// Where a message landed: inbox, a tab, or spam (warmup.md §4 "Record where it landed"). Pure mappings from what
// each provider tells us, so every provider's answer is in the test table.

export const INBOUND_PLACEMENTS = ['inbox', 'tab', 'spam'] as const;
export type InboundPlacement = (typeof INBOUND_PLACEMENTS)[number];

// Gmail's tabs. Primary (CATEGORY_PERSONAL) is the inbox itself.
const GMAIL_TABS = new Set(['CATEGORY_PROMOTIONS', 'CATEGORY_UPDATES', 'CATEGORY_SOCIAL', 'CATEGORY_FORUMS']);

// Junk folders by name, for servers that do not mark theirs with SPECIAL-USE \Junk (RFC 6154).
const JUNK_FOLDER_NAMES = [
  '[gmail]/spam',
  '[google mail]/spam',
  'junk',
  'junk e-mail',
  'junk email',
  'spam',
  'bulk mail',
];

/** Gmail labels to a placement. Null for anything outside the inbox and spam: sent, drafts, trash, archived. */
export function gmailPlacement(labelIds: readonly string[]): InboundPlacement | null {
  const labels = new Set(labelIds);
  if (labels.has('SPAM')) return 'spam';
  if (labels.has('TRASH') || !labels.has('INBOX')) return null;
  return [...labels].some((label) => GMAIL_TABS.has(label)) ? 'tab' : 'inbox';
}

export const GRAPH_FOLDERS = ['inbox', 'junkemail'] as const;
export type GraphFolder = (typeof GRAPH_FOLDERS)[number];

/** Outlook: Junk Email is spam; the Focused Inbox's "Other" tab is a tab; the rest of the Inbox is the inbox. */
export function graphPlacement(folder: GraphFolder, inferenceClassification?: string): InboundPlacement {
  if (folder === 'junkemail') return 'spam';
  return inferenceClassification?.toLowerCase() === 'other' ? 'tab' : 'inbox';
}

export type ImapFolderInfo = { path: string; specialUse?: string };

/** The junk folder: the one marked \Junk, else a well-known name, at the top level or under INBOX. */
export function findJunkFolder(folders: readonly ImapFolderInfo[]): string | undefined {
  const marked = folders.find((folder) => folder.specialUse === '\\Junk');
  if (marked) return marked.path;
  for (const name of JUNK_FOLDER_NAMES) {
    const named = folders.find((folder) => folderName(folder.path) === name);
    if (named) return named.path;
  }
  return undefined;
}

const TRASH_FOLDER_NAMES = ['trash', 'deleted items', 'deleted messages', 'bin', 'deleted'];

/** The bin: the folder marked \Trash, else a well-known name, at the top level or under INBOX. */
export function findTrashFolder(folders: readonly ImapFolderInfo[]): string | undefined {
  const marked = folders.find((folder) => folder.specialUse === '\\Trash');
  if (marked) return marked.path;
  for (const name of TRASH_FOLDER_NAMES) {
    const named = folders.find((folder) => folderName(folder.path) === name);
    if (named) return named.path;
  }
  return undefined;
}

/** A folder by its name, at the top level or under INBOX on servers that nest everything there. */
export function findFolderNamed(folders: readonly ImapFolderInfo[], name: string): string | undefined {
  return folders.find((folder) => folderName(folder.path) === name.toLowerCase())?.path;
}

// "INBOX.Junk" and "INBOX/Junk" are the same folder as "Junk" on servers that nest everything under INBOX.
function folderName(path: string): string {
  return path.toLowerCase().replace(/^inbox[./]/, '');
}
