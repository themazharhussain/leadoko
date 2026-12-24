/** Copy for the home page sections. Kept out of the components so they stay about layout. */

export const PAIN_POINTS = [
  'Hours on Google, building a list in a spreadsheet.',
  'Guessing who the right person is, then hunting for their email.',
  'Writing the same email again and again.',
  'Chasing people who never reply, and losing track of who you asked.',
] as const;

export const RISK_REMOVERS = ['No card needed', 'No contract', 'Cancel any time'] as const;

export const EXAMPLE_PROMPTS = [
  'Every League One football club',
  'Independent gyms in Manchester',
  'Heads of HR at UK law firms',
] as const;

export const DEFAULT_PROMPT = 'Every vegan café in Bristol';

export const FIND_FACTS = [
  { title: 'Right person', text: 'Owners, heads of department, decision makers. Not info@.' },
  { title: 'Verified', text: 'Every address checked, so you don’t burn your domain on bounces.' },
  { title: 'No spreadsheets', text: 'No list buying, no CSV uploads, no copy and paste.' },
] as const;

export const SEND_FACTS = [
  { title: 'Your own accounts', text: 'Google Workspace or Microsoft 365, on domains you own.' },
  {
    title: 'A plan for your volume',
    text: '1,000 emails a day? You’ll need 30 email accounts on 10 domains. We work it out.',
  },
  { title: 'Safe pace', text: 'Up to 40 emails a day from each account, spread across all of them.' },
] as const;

export const READY_FACTS = [
  {
    title: '30 day warm up',
    text: 'Every account you link is warmed up and checked daily before it sends a campaign.',
  },
  { title: 'Watch it happen', text: 'See how many days are left for each account, then “Ready” when it can send.' },
  { title: 'No contract', text: 'If you don’t like us, we’ll take your kite down. No awkward calls.' },
] as const;

export const REPLY_RULES = [
  {
    when: 'They’re interested',
    outcome: 'You get the alert',
    detail: 'with the thread and their details ready to pick up.',
  },
  { when: 'They say no thanks', outcome: 'Unsubscribed for good.', detail: 'They won’t hear from you again.' },
  { when: 'They’re away', outcome: 'We wait.', detail: 'Sending picks up the day they’re back.' },
] as const;

export const EXAMPLE_INBOX = [
  {
    name: 'Hannah Price',
    org: 'Harbourside FC',
    time: '09:14',
    text: 'This sounds like a good fit for next season. Could we get a call in on Thursday?',
  },
  {
    name: 'Dev Okafor',
    org: 'Ashdown Rovers',
    time: 'Yesterday',
    text: 'Happy to look at this. Can you send over pricing?',
  },
  { name: 'Sophie Marsh', org: 'Wexcombe Town', time: 'Mon', text: 'Forwarding to our CEO, he’ll want to hear more.' },
] as const;

export const BEFORE_AFTER = [
  { before: 'Google every organisation and build a spreadsheet', after: 'Write one sentence' },
  { before: 'Guess who the right person is', after: 'We find the organisations and the right person at each' },
  { before: 'Hunt down email addresses that might bounce', after: 'Every address is checked before anything sends' },
  { before: 'Write every email one by one', after: 'Personal emails go out daily from your own inbox' },
  { before: 'Remember who to chase, and when', after: 'Follow ups send themselves until someone replies' },
  { before: 'Wade through out of office and no thanks replies', after: 'Only the yeses reach you' },
] as const;

export const FAQS = [
  {
    question: 'Do I need my own domains and email accounts?',
    answer:
      'Yes. You buy your own domains and Google Workspace or Microsoft 365 email accounts, and we tell you exactly how many you need for the number of emails you want to send. Use separate domains, not your main website, so your main domain stays protected. Then link them to Leadoko in a couple of clicks.',
  },
  {
    question: 'How long before I can start sending?',
    answer:
      'About 30 days. Every new email account is warmed up first so your emails land in inboxes. We show you how many days are left, and your campaigns start sending as soon as your accounts are ready.',
  },
  {
    question: 'Where do the contacts come from?',
    answer:
      'Leadoko searches verified business contact data from leading providers and public sources, then picks the most relevant person at each organisation. You can also import your own list.',
  },
  {
    question: 'Will my emails land in spam?',
    answer:
      'Every email account is warmed up for 30 days before it sends a campaign, then emails go out at a steady daily pace with warm up still running in the background. We check each account’s health every day and pause it if anything looks wrong.',
  },
  {
    question: 'Is cold emailing allowed?',
    answer:
      'In the UK, emailing people at companies about something relevant to their role is generally allowed when every email gives a clear way to opt out. Leadoko adds that and unsubscribes people automatically. Sole traders and partnerships have stricter rules, so check before contacting them.',
  },
  {
    question: 'Can I use my own email list?',
    answer:
      'Yes. Upload a CSV from Excel, Google Sheets or your CRM and add the contacts to any campaign. You can export your contacts any time too.',
  },
] as const;

/** Fake "people found" for the launch preview. Clearly labelled as an example on screen. */
export const PREVIEW_PEOPLE = [
  { name: 'Sam Hollis', role: 'Owner' },
  { name: 'Priya Shah', role: 'Head of Partnerships' },
  { name: 'Tom Reeves', role: 'Commercial Manager' },
  { name: 'Ella Moore', role: 'Founder' },
  { name: 'Marcus Bell', role: 'Operations Director' },
] as const;

export const PREVIEW_REPLIES = [
  'Thanks for getting in touch. This sounds like something we’d be up for. Are you free for a call next week?',
  'Good timing, we were just talking about this. Can you send over some more details?',
  'Happy to chat. What does it cost and how quickly could we start?',
] as const;
