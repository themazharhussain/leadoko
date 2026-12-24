import { exampleRandom, minutesAgo } from '@leadoko/ui/utils/exampleRandom';
import type { Contact, EmailVersion, PersonState, TemplateEmail } from '@/types/types';

/**
 * Example campaigns, their saved emails, the people in them and their replies, until the API exists.
 * Lives for the browser tab; a reload starts fresh.
 * TODO: Apply api here. Delete once campaigns, templates, contacts and replies call the API.
 */

const random = exampleRandom(11);

// Campaigns come from the API now; these only tie the example saved emails, people and replies to one.
const CAMPAIGNS: { id: string; name: string; templateId: string; emailed: number; opened: number }[] = [
  { id: 'c1', name: 'League One football clubs', templateId: 't1', emailed: 612, opened: 401 },
  { id: 'c2', name: 'Vegan cafés in Bristol', templateId: 't2', emailed: 388, opened: 252 },
  { id: 'c3', name: 'Gyms in Manchester', templateId: 't3', emailed: 244, opened: 110 },
  { id: 'c4', name: 'Cotswolds wedding venues', templateId: 't4', emailed: 0, opened: 0 },
  { id: 'c5', name: 'Yorkshire breweries', templateId: 't3', emailed: 1022, opened: 603 },
  { id: 'c6', name: 'Leeds dentists', templateId: 't3', emailed: 320, opened: 173 },
];

const version = (subject: string, body: string, sent = 0, opened = 0, replied = 0): EmailVersion => ({
  subject,
  body,
  sent,
  opened,
  replied,
});
const email = (id: string, waitDays: number, ...versions: EmailVersion[]): TemplateEmail => ({
  id,
  waitDays,
  versions,
});

const TEMPLATES = [
  {
    id: 't1',
    name: 'Sponsorship intro',
    emails: [
      email(
        't1-e1',
        0,
        version(
          'A quick idea for [company]',
          'Hi [first name],\n\nI think we could help [company] bring in more sponsors next season. Two clubs like yours started with us this year.\n\nWould a short call next week be useful?\n\nThanks,\nSam',
          540,
          352,
          48
        ),
        version(
          '[first name], quick one about next season',
          'Hi [first name],\n\nShort one. We’re putting together sponsorship deals for next season and [company] is top of our list.\n\nWorth a 15 minute chat?\n\nSam',
          536,
          371,
          63
        )
      ),
      email(
        't1-e2',
        2,
        version(
          '',
          'Hi [first name],\n\nJust checking this reached you. Happy to send a one page summary if that’s easier than a call.\n\nSam',
          702,
          318,
          31
        )
      ),
      email(
        't1-e3',
        4,
        version(
          '',
          'Hi [first name],\n\nOne last note from me. If it’s not the right time, no problem at all. Just let me know and I’ll stop here.\n\nSam',
          588,
          240,
          24
        )
      ),
    ],
  },
  {
    id: 't2',
    name: 'Free sample offer',
    emails: [
      email(
        't2-e1',
        0,
        version(
          'Something new for [company]',
          'Hi [first name],\n\nWe supply independent cafés across the South West, delivered weekly with no minimum order.\n\nCan I drop off a free sample for your team to try?\n\nSam',
          196,
          128,
          21
        ),
        version(
          'A free sample for [company]?',
          'Hi [first name],\n\nWe’d love [company] to try what we make. A free sample, no strings.\n\nShall I drop one round this week?\n\nSam',
          192,
          131,
          25
        )
      ),
      email(
        't2-e2',
        3,
        version(
          '',
          'Hi [first name],\n\nThe free sample offer still stands. Just reply with a good day and I’ll bring it over.\n\nSam',
          240,
          104,
          12
        )
      ),
    ],
  },
  {
    id: 't3',
    name: 'Short and friendly',
    emails: [
      email(
        't3-e1',
        0,
        version(
          'Quick question, [first name]',
          'Hi [first name],\n\nI’ll keep this short. We help businesses like [company] find new customers without lifting a finger.\n\nOpen to a quick chat?\n\nSam',
          1586,
          886,
          152
        )
      ),
      email(
        't3-e2',
        3,
        version(
          '',
          'Hi [first name],\n\nFollowing up in case this got buried. Happy to send a short summary instead.\n\nSam',
          1210,
          512,
          41
        )
      ),
    ],
  },
  { id: 't4', name: 'Wedding venues', emails: [email('t4-e1', 0, version('', ''))] },
];

const ORGS: Record<string, string[]> = {
  c1: ['Harbourside FC', 'Ashdown Rovers', 'Wexcombe Town', 'Millbrook United', 'Castleford Athletic'],
  c2: ['Leaf & Bean', 'The Green Spoon', 'Oatfield Kitchen', 'Sprout Café'],
  c3: ['Iron Works Gym', 'Northern Strength', 'Ancoats Fitness'],
  c4: ['Hartwell Barn', 'Coln Manor'],
  c5: ['Dales Brewing Co', 'Ouse Valley Ales', 'Three Peaks Brewery'],
  c6: ['Headrow Dental', 'Roundhay Smiles'],
};

const FIRST = ['Hannah', 'Dev', 'Sam', 'Sophie', 'Priya', 'Tom', 'Aisha', 'Ben', 'Chloe', 'Daniel', 'Ella', 'Grace'];
const LAST = ['Price', 'Okafor', 'Hollis', 'Marsh', 'Shah', 'Bennett', 'Khan', 'Walsh', 'Doyle', 'Reid'];
const ROLES = ['Owner', 'Managing Director', 'Commercial Manager', 'Head of Marketing', 'Founder', 'General Manager'];

function personState(c: { id: string }): PersonState {
  if (c.id === 'c4') return 'waiting';
  const roll = random.next();
  if (roll < 0.1) return 'waiting';
  if (roll < 0.6) return 'emailed';
  if (roll < 0.84) return 'replied';
  if (roll < 0.95) return 'finished';
  return roll < 0.98 ? 'bounced' : 'opted_out';
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '');

const PEOPLE: Contact[] = Array.from({ length: 420 }, (_, index) => {
  const c = CAMPAIGNS[index % CAMPAIGNS.length];
  const first = random.pick(FIRST);
  const org = random.pick(ORGS[c.id]);
  const website = `${slug(org)}.com`;
  const state = personState(c);
  return {
    id: `p${index}`,
    name: `${first} ${random.pick(LAST)}`,
    email: `${first.toLowerCase()}@${website}`,
    role: random.pick(ROLES),
    org,
    website,
    campaign: { id: c.id, name: c.name },
    state,
    lastEmailedAt: state === 'waiting' ? undefined : minutesAgo(random.between(0, 30) * 1440),
    doNotContact: false,
  };
});

export const exampleCampaigns = {
  campaigns: CAMPAIGNS,
  templates: TEMPLATES,
  people: PEOPLE,
};
