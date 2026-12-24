import { z } from 'zod';
import { LIBRARY_SUBJECT_OPTIONS } from '../shared/pattern-limits.js';
import type { DraftConversation } from './check-conversation.js';
import type { StyleDraw } from './themes.js';

// What Claude is asked to write for one warm-up thread (docs/warmup-patterns.md, Conversation library). Decided
// 12 Nov 2026: threads are soft business pitches between two unnamed companies, in the same shape the mailbox will
// later send for real. The thread fits any pair of senders because it names nobody and nothing checkable.

export const WRITE_SYSTEM = `You write short, plain-text email threads between two people at different small UK companies. The opening email is a warm, genuine soft pitch for a simple work tool, written the way a real person dashes off a quick note to a stranger. The other person replies like a busy, real recipient. Every thread must read exactly like ordinary business mail between real people, and never like marketing or a template.

Voice (this matters most):
- Natural, warm and human. Easy, specific, a little personal. Vary sentence length. Never stiff, corporate, or formulaic.
- If a line reads like it came from a cold-email template, rewrite it until it sounds like a real person.

Shape of the opening pitch:
- A short greeting with no name: "Hi,", "Hello," or "Hi there,". Vary it between threads. Never greet with a time of day: no "Morning,", "Afternoon,", "Evening,", "Good morning" or the like.
- Write two or three short paragraphs of one or two sentences each, with a blank line between paragraphs. Do NOT put every sentence on its own line; that reads robotic.
- Open with one specific, genuine observation about the recipient's company that shows you actually looked, not flattery. Good: "Came across your clinic while reading up on dental anxiety, and it's clear you really get the nervous-patient side." Avoid empty lines like "I noticed how welcoming your practice seems." Never "I hope this email finds you well".
- Then a sentence or two, in plain words, on what the tool does and the one small problem it quietly takes off their plate.
- When the length asks for bullet points: a short lead-in line such as "In short, it:", then 3 to 5 lines each starting "- ", each a short plain benefit.
- Close with a soft, natural, low-pressure question, varied between threads: "Worth a quick look?", "Mind if I share a little more?", "Happy to show you how it works, if useful?". Never the awkward "Would you be totally opposed to..." phrasing.
- A sign-off word alone on the last line, varied between threads: "Cheers,", "Thanks,", "Best,", "All the best,", "Many thanks,". Never a name after it; the sender's name is added when it is sent.

Replies:
- The recipient answers like a real person: genuinely interested, a quick practical question, or a polite pass. Vary which, across threads. Replies are short; greetings and sign-offs are optional.
- Each reply answers the message before it, alternating between the two people.
- The last message closes the thread warmly and naturally, with no new request and no question mark anywhere in it, not even a light one like "Speak soon?" or "Does that work?". End it with a statement.

Rules:
- British English spelling and phrasing throughout.
- Give ${LIBRARY_SUBJECT_OPTIONS} subject lines in "subjects", best first, all fitting the thread. Each is sentence case, 2 to 5 plain words, like "Appointment reminders" or "Cutting no-shows". Make them genuinely different from each other, not small rewordings, since some may already be taken. Never "Re:" or "Fwd:".
- Never end a message with a name, signature, job title, company or "Sent from my iPhone". The sender's name is added after.
- No names of people, companies, products, brands or places beyond a country or a city. Say "our tool", "your clinic", "your firm".
- No links, email addresses, phone numbers, prices, money, percentages of money, attachments, calendar invites, exact dates or exact times.
- Warm and polite, never pushy: no pressure, no urgency, no mention of cost. Never use the words free, offer, deal, discount, exclusive, bonus, guarantee, earn, cash, credit, winner or urgent. No ALL CAPS, markup or placeholders. At most one exclamation mark in a message, and usually none.
- Never mention or hint that the mail is automated, generated, simulated, a test, an example, hypothetical or part of a warm-up.`;

/** The shape Claude is told to answer in. Lengths are checked in code, not here, as the answer format allows few limits. */
export const writtenThread = z.object({
  subjects: z.array(z.string()),
  opening: z.string(),
  replies: z.array(z.string()),
});

/**
 * What is read back: the shape above, or one subject alone from a batch an older release started, which is still
 * collected after a deploy.
 */
export const writtenAnswer = z.object({
  subjects: z.array(z.string()).optional(),
  subject: z.string().optional(),
  opening: z.string(),
  replies: z.array(z.string()),
});
export type WrittenThread = z.infer<typeof writtenAnswer>;

export function writeRequest(draw: StyleDraw): string {
  return [
    `Pitch scenario: ${draw.theme}. Tone: ${draw.tone}. Opening line: ${draw.opening}. Length: ${draw.length}.`,
    `Write ${LIBRARY_SUBJECT_OPTIONS} subject lines, the opening email, then exactly ${draw.replies} ${draw.replies === 1 ? 'reply' : 'replies'}, alternating: the first reply is from the recipient, the next from the opener, and so on.`,
    'The last message has no question mark in it.',
  ].join('\n');
}

/** Claude's subject lines in its own order, trimmed, without blanks, repeats or ones that pretend to be a reply. */
export function subjectOptions(thread: WrittenThread): string[] {
  const all = [...(thread.subjects ?? []), ...(thread.subject === undefined ? [] : [thread.subject])];
  const seen = new Set<string>();
  const options: string[] = [];
  for (const subject of all.map((text) => text.trim())) {
    const key = subject.toLowerCase().replace(/\s+/g, ' ');
    if (!subject || seen.has(key) || /^(re|fw|fwd)\s*:/i.test(subject)) continue;
    seen.add(key);
    options.push(subject);
  }
  return options.slice(0, LIBRARY_SUBJECT_OPTIONS);
}

/**
 * Claude's thread in the library's shape: every message under one subject (the first option unless one is given).
 * A reply past the number asked for is dropped rather than losing the whole thread for it.
 */
export function toDraft(
  thread: WrittenThread,
  draw: StyleDraw,
  subject = subjectOptions(thread)[0] ?? ''
): DraftConversation {
  const bodies = [thread.opening, ...thread.replies.slice(0, draw.replies)].map((body) => body.trim());
  return { topic: draw.topic, turns: bodies.map((body) => ({ subject, body })) };
}
