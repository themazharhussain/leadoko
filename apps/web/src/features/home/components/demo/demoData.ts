import type { StatusTone } from '@leadoko/ui/components/ui/StatusTag';

// The home page's own example workspace. Kept here, not borrowed from the dashboard, because it stays after the
// dashboard's example data is replaced by the real API.

export type DemoReply = { name: string; org: string; campaign: string; time: string; text: string; dealtWith: boolean };

export const DEMO_REPLIES: readonly DemoReply[] = [
  {
    name: 'Hannah Price',
    org: 'Harbourside FC',
    campaign: 'League One football clubs',
    time: '09:14',
    text: 'This sounds like a good fit for next season. Could we get a call in on Thursday?',
    dealtWith: false,
  },
  {
    name: 'Dev Okafor',
    org: 'Ashdown Rovers',
    campaign: 'League One football clubs',
    time: '08:51',
    text: 'Happy to look at this. Can you send over your prices?',
    dealtWith: false,
  },
  {
    name: 'Priya Shah',
    org: 'Leaf & Bean',
    campaign: 'Vegan cafés in Bristol',
    time: 'Yesterday',
    text: 'Yes please, send me some more details and we can take it from there.',
    dealtWith: false,
  },
  {
    name: 'Tom Bennett',
    org: 'Dales Brewing Co',
    campaign: 'Yorkshire breweries',
    time: 'Yesterday',
    text: 'Can you call me on Friday morning? Before 11 is best.',
    dealtWith: false,
  },
  {
    name: 'Sophie Marsh',
    org: 'Wexcombe Town',
    campaign: 'League One football clubs',
    time: 'Mon',
    text: 'Forwarding this to our CEO, she’ll want to hear more.',
    dealtWith: false,
  },
  {
    name: 'Aisha Khan',
    org: 'The Green Spoon',
    campaign: 'Vegan cafés in Bristol',
    time: 'Mon',
    text: 'Free Tuesday afternoon if that works for you.',
    dealtWith: true,
  },
  {
    name: 'Ben Walsh',
    org: 'Ouse Valley Ales',
    campaign: 'Yorkshire breweries',
    time: 'Fri',
    text: 'Go on then, what would it cost for a place our size?',
    dealtWith: true,
  },
];

export type DemoCampaign = {
  name: string;
  who: string;
  state: string;
  tone: StatusTone;
  emailed: number;
  replied: number;
  talk: number;
};

export const DEMO_CAMPAIGNS: readonly DemoCampaign[] = [
  {
    name: 'League One football clubs',
    who: 'Commercial managers at every League One club',
    state: 'Flying',
    tone: 'good',
    emailed: 612,
    replied: 71,
    talk: 14,
  },
  {
    name: 'Yorkshire breweries',
    who: 'Founders of craft breweries in Yorkshire',
    state: 'Flying',
    tone: 'good',
    emailed: 1022,
    replied: 124,
    talk: 21,
  },
  {
    name: 'Vegan cafés in Bristol',
    who: 'Owners of plant-based cafés in Bristol',
    state: 'Flying',
    tone: 'good',
    emailed: 388,
    replied: 46,
    talk: 9,
  },
  {
    name: 'Gyms in Manchester',
    who: 'Owners of independent gyms in Manchester',
    state: 'Paused',
    tone: 'neutral',
    emailed: 244,
    replied: 20,
    talk: 3,
  },
  {
    name: 'Cotswolds wedding venues',
    who: 'Wedding coordinators at Cotswolds venues',
    state: 'Starting',
    tone: 'info',
    emailed: 0,
    replied: 0,
    talk: 0,
  },
];

export type DemoMailbox = {
  address: string;
  via: string;
  state: string;
  tone: StatusTone;
  sentToday: number;
  limit: number;
  /** Days of warm up done, while it is still getting ready. */
  warmUpDay?: number;
};

export const DEMO_MAILBOXES: readonly DemoMailbox[] = [
  { address: 'sam@harbourmedia.co.uk', via: 'Google', state: 'Ready', tone: 'good', sentToday: 18, limit: 20 },
  { address: 'amy@harbourmedia.co.uk', via: 'Google', state: 'Ready', tone: 'good', sentToday: 16, limit: 20 },
  { address: 'jess@harbour-media.com', via: 'Google', state: 'Ready', tone: 'good', sentToday: 20, limit: 20 },
  {
    address: 'sam@tryharbour.co.uk',
    via: 'Microsoft',
    state: 'Getting ready · day 12',
    tone: 'waiting',
    sentToday: 19,
    limit: 27,
    warmUpDay: 12,
  },
  {
    address: 'hello@getharbour.uk',
    via: 'Microsoft',
    state: 'Getting ready · day 5',
    tone: 'waiting',
    sentToday: 9,
    limit: 13,
    warmUpDay: 5,
  },
  {
    address: 'events@harbour-events.com',
    via: 'Other provider',
    state: 'Needs your help',
    tone: 'critical',
    sentToday: 0,
    limit: 0,
  },
];

export type DemoContact = { name: string; email: string; role: string; org: string; state: string; tone: StatusTone };

export const DEMO_CONTACTS: readonly DemoContact[] = [
  {
    name: 'Hannah Price',
    email: 'hannah@harboursidefc.co.uk',
    role: 'Commercial Manager',
    org: 'Harbourside FC',
    state: 'Wants to talk',
    tone: 'hot',
  },
  {
    name: 'Dev Okafor',
    email: 'dev@ashdownrovers.co.uk',
    role: 'Commercial Manager',
    org: 'Ashdown Rovers',
    state: 'Replied',
    tone: 'good',
  },
  {
    name: 'Priya Shah',
    email: 'priya@leafandbean.co.uk',
    role: 'Owner',
    org: 'Leaf & Bean',
    state: 'Opened it',
    tone: 'neutral',
  },
  {
    name: 'Tom Bennett',
    email: 'tom@dalesbrewingco.co.uk',
    role: 'Founder',
    org: 'Dales Brewing Co',
    state: 'Emailed',
    tone: 'neutral',
  },
  {
    name: 'Grace Walsh',
    email: 'grace@hartwellbarn.co.uk',
    role: 'Wedding Coordinator',
    org: 'Hartwell Barn',
    state: 'Not emailed yet',
    tone: 'neutral',
  },
  {
    name: 'Ben Doyle',
    email: 'ben@ironworksgym.co.uk',
    role: 'Owner',
    org: 'Iron Works Gym',
    state: 'Do not contact',
    tone: 'waiting',
  },
];

export const DEMO_PLAN = { name: 'Grow', price: '£179 a month', renews: '28 November', used: 1612, allowance: 2500 };
