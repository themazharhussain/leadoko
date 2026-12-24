/** Copy for the home page sections. Kept out of the components so they stay about layout. */

export const RISK_REMOVERS = ['No card needed', 'No contract', 'Cancel any time'] as const;

/** Mailboxes Leadoko connects to. Shown as text chips, never third-party logos. */
export const PROVIDERS = ['Google Workspace', 'Microsoft 365', 'IMAP / SMTP', 'Outlook', 'Gmail'] as const;

/** True product limits, shown on the home page. They match the sending rules in the backend. */
export const LIMITS = {
  followUps: 3,
  followUpDays: [3, 5, 7],
  newPeoplePerDay: 5,
  hoursStart: '08:00',
  hoursEnd: '18:00',
  sendingHours: 10,
} as const;

export const EXAMPLE_PROMPTS = [
  'Independent gyms in Denver',
  'Dental clinics in Phoenix',
  'Heads of HR at law firms in Chicago',
] as const;

export const DEFAULT_PROMPT = 'Every vegan café in Austin';

export const STEPS = [
  {
    title: 'Connect your inboxes',
    text: 'Link Google Workspace, Microsoft 365 or any IMAP/SMTP mailbox. Add as many as you like.',
  },
  {
    title: 'Describe who to reach',
    text: 'Say it in plain words. Leadoko finds the right companies and the right person at each.',
  },
  {
    title: 'Send and get replies',
    text: 'Every address is verified, then the campaign and follow-ups go out. You see the interested replies in one place.',
  },
] as const;

export const STATS = [
  { value: LIMITS.followUps, label: 'follow-ups after the first email' },
  { value: LIMITS.newPeoplePerDay, label: 'new people a day from each inbox' },
  { value: LIMITS.sendingHours, label: 'sending hours a day, 08:00 to 18:00 on weekdays' },
  { value: 14, label: 'day free trial, no card needed' },
] as const;

export const FAQS = [
  {
    question: 'Do I need my own email accounts?',
    answer:
      'Yes. You connect your own inboxes: Google Workspace, Microsoft 365, or any mailbox that works over IMAP and SMTP. We recommend separate domains from your main website, so your main domain stays protected. Linking an inbox takes a couple of clicks.',
  },
  {
    question: 'How many emails can each inbox send?',
    answer:
      'Leadoko sends from each inbox at a safe pace: up to 5 new people a day plus their follow-ups, around 20 emails a day. A newly connected inbox starts slower and builds up over its first weeks. More inboxes just means your campaign goes out faster.',
  },
  {
    question: 'Where do the contacts come from?',
    answer:
      'Leadoko searches business contact data from trusted providers and public sources, then picks the most relevant person at each company. Every email address is verified before anything is sent. You can also upload your own list.',
  },
  {
    question: 'When does Leadoko send, and when does it stop?',
    answer:
      'Emails go out on weekdays between 08:00 and 18:00, inside the daily limit of each inbox. Follow-ups go out on day 3, 5 and 7. Sending to a person stops the moment they reply or opt out, and anyone who opts out is never emailed again.',
  },
  {
    question: 'Is cold emailing allowed?',
    answer:
      'In many places, emailing people at companies about something relevant to their role is allowed when every email gives a clear way to opt out. Leadoko adds that and handles opt-outs for you. Rules differ by country and by type of business, so check the rules where you sell.',
  },
  {
    question: 'Can I use my own email list?',
    answer:
      'Yes. Upload a CSV from Excel, Google Sheets or your CRM and add the contacts to any campaign. You can export your contacts any time too.',
  },
] as const;

/** Fake "people found" for the preview. Clearly labelled as an example on screen. */
export const PREVIEW_PEOPLE = [
  { name: 'Sam Hollis', role: 'Owner' },
  { name: 'Priya Shah', role: 'Owner' },
  { name: 'Tom Reeves', role: 'General Manager' },
  { name: 'Ella Moore', role: 'Founder' },
  { name: 'Marcus Bell', role: 'Operations Manager' },
] as const;

export const PREVIEW_REPLIES = [
  'Thanks for getting in touch. This sounds like something we’d be up for. Are you free for a call next week?',
  'Good timing, we were just talking about this. Can you send over some more details?',
  'Happy to chat. What does it cost and how quickly could we start?',
] as const;

/** Example leads that tick over to "Verified" in the feature cards. */
export const EXAMPLE_LEADS = [
  { name: 'Hannah Price', role: 'General Manager', email: 'hannah@summitfitness.com' },
  { name: 'Dev Okafor', role: 'Owner', email: 'dev@peakstrengthgym.com' },
  { name: 'Sophie Marsh', role: 'Owner', email: 'sophie@cherrycreekyoga.com' },
  { name: 'Tom Bennett', role: 'Founder', email: 'tom@rockyridgeclimbing.com' },
] as const;

/** Example interested replies for the inbox cards. */
export const EXAMPLE_REPLIES = [
  {
    name: 'Hannah Price',
    org: 'Summit Fitness',
    time: '9:14 AM',
    text: 'This sounds like a good fit. Could we have a call on Thursday?',
  },
  {
    name: 'Dev Okafor',
    org: 'Peak Strength Gym',
    time: '8:52 AM',
    text: 'Happy to look at this. Can you send over pricing?',
  },
  {
    name: 'Sophie Marsh',
    org: 'Cherry Creek Yoga',
    time: 'Yesterday',
    text: 'Forwarding this to my business partner. She’ll want to hear more.',
  },
  { name: 'Tom Bennett', org: 'Rocky Ridge Climbing', time: 'Yesterday', text: 'Good timing. Let’s talk next week.' },
] as const;
