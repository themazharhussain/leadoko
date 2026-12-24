// The sectors warm-up pitches are aimed at, and the British folder words a busy person files inbound pitches under
// (docs/warmup.md §4, The folder a warm-up email is filed into). A mailbox picks one word per topic and keeps it.
// Decided 12 Nov 2026: warm-up threads are soft business pitches between unnamed companies, so a mailbox's history
// matches the campaign mail it will send once ready.

export const TOPICS = [
  'recruiting',
  'finance',
  'marketing',
  'healthcare',
  'logistics',
  'legal',
  'hospitality',
  'general',
] as const;
export type Topic = (typeof TOPICS)[number];

export const TOPIC_FOLDER_WORDS: Record<Topic, readonly string[]> = {
  recruiting: ['Recruiting', 'Hiring tools', 'Talent', 'Agencies'],
  finance: ['Finance tools', 'Accounts', 'Reporting', 'Bookkeeping'],
  marketing: ['Marketing', 'Growth', 'Campaign tools', 'Analytics'],
  healthcare: ['Clinic admin', 'Practice', 'Health tech', 'Patients'],
  logistics: ['Logistics', 'Deliveries', 'Fleet', 'Warehouse'],
  legal: ['Legal tech', 'Case work', 'Compliance', 'Contracts'],
  hospitality: ['Bookings', 'Venue', 'Guests', 'Front of house'],
  general: ['New business', 'Partnerships', 'Review later', 'Tools', 'Leads'],
};

export function isTopic(value: string): value is Topic {
  return (TOPICS as readonly string[]).includes(value);
}
