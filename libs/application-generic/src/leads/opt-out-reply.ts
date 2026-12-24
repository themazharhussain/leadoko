// A reply that only asks us to stop ("STOP", "Please remove me") is an opt-out, not a conversation: the person goes on
// the do-not-email list for good (UK PECR). Strict on purpose: the request must lead the reply, and anything after it
// may only be a sign-off, a name or a phone's "Sent from" line. Any other words mean a person to answer, never a rule.

// Every way people ask to stop, as words after normalise() (lower case, no apostrophes or punctuation). Matched
// longest first, so "remove me from your list" wins over "remove me".
const OPT_OUT_PHRASES = [
  // remove / take off / delete
  'remove me',
  'remove me please',
  'please remove me',
  'please remove',
  'remove',
  'remove us',
  'please remove us',
  'remove me from your list',
  'remove me from this list',
  'remove me from the list',
  'remove me from your mailing list',
  'remove me from your email list',
  'remove me from your emails',
  'remove me from your database',
  'remove me from your contacts',
  'remove me from all lists',
  'please remove me from your list',
  'please remove me from your mailing list',
  'please remove me from this list',
  'please remove me from your database',
  'remove us from your list',
  'remove us from your mailing list',
  'please remove us from your list',
  'remove my email',
  'remove my email address',
  'remove my address',
  'remove my details',
  'remove my name',
  'please remove my email',
  'please remove my email address',
  'please remove my details',
  'remove from list',
  'remove from your list',
  'remove from mailing list',
  'take me off',
  'take me off your list',
  'take me off this list',
  'take me off the list',
  'take me off your mailing list',
  'take me off your email list',
  'take me off your database',
  'please take me off',
  'please take me off your list',
  'please take me off this list',
  'please take me off your mailing list',
  'take us off your list',
  'please take us off your list',
  'delete my email',
  'delete my email address',
  'delete my details',
  'delete my data',
  'delete my information',
  'please delete my details',
  'please delete my data',
  'erase my data',
  'erase my details',
  // unsubscribe / opt out
  'unsubscribe',
  'unsubscribe me',
  'unsubscribe me please',
  'please unsubscribe',
  'please unsubscribe me',
  'unsubscribe please',
  'unsubscribe me from your list',
  'unsubscribe me from this list',
  'unsubscribe me from your mailing list',
  'please unsubscribe me from your list',
  'unsubscribe from this list',
  'unsubscribe from your list',
  'unsub',
  'opt out',
  'opt-out',
  'optout',
  'opt me out',
  'please opt me out',
  'i would like to unsubscribe',
  'i want to unsubscribe',
  'id like to unsubscribe',
  'i would like to opt out',
  // stop
  'stop',
  'stop please',
  'please stop',
  'stop emailing',
  'stop emailing me',
  'please stop emailing me',
  'stop emailing us',
  'stop sending me emails',
  'stop sending emails',
  'stop sending me these emails',
  'please stop sending me emails',
  'stop contacting me',
  'please stop contacting me',
  'stop contacting us',
  'stop messaging me',
  'stop spamming me',
  'stop spamming',
  'stop the emails',
  'stop these emails',
  'please stop these emails',
  // do not / never / no more
  'do not email me',
  'do not email me again',
  'dont email me',
  'dont email me again',
  'please do not email me',
  'please do not email me again',
  'please dont email me',
  'please dont email me again',
  'do not email',
  'dont email',
  'do not email us',
  'do not contact me',
  'do not contact me again',
  'dont contact me',
  'dont contact me again',
  'please do not contact me',
  'please dont contact me',
  'do not contact us',
  'never email me again',
  'never contact me again',
  'never email me',
  'no more emails',
  'no more emails please',
  'please no more emails',
  'no further emails',
  'no further contact',
  'no more contact',
  'no more messages',
  'i do not want these emails',
  'i dont want these emails',
  'i do not want to receive these emails',
  'i dont want to receive these emails',
  'i do not want to hear from you',
  'i dont want to hear from you',
  'i do not wish to be contacted',
  'i dont wish to be contacted',
  'i do not wish to receive these emails',
  'leave me alone',
  'please leave me alone',
  'gdpr remove me',
  'gdpr please remove me',
];

// Polite words people put before the request ("No thanks, please remove me"), skipped before matching.
const LEAD_INS = [
  'no thank you',
  'no thanks',
  'not interested',
  'not interested thanks',
  'not interested thank you',
  'thanks but',
  'thank you but',
  'sorry',
  'hi',
  'hello',
  'hi there',
  'hello there',
  'dear sir',
  'dear sir or madam',
  'no',
];

// What may follow the request: a thank-you or sign-off, then a name of up to three words.
const SIGN_OFFS = [
  'not interested thanks',
  'not interested thank you',
  'not interested',
  'many thanks',
  'thanks very much',
  'thank you',
  'kind regards',
  'best regards',
  'best wishes',
  'regards',
  'thanks',
  'cheers',
  'best',
  'ta',
];
const NAME_WORDS_MAX = 3;
// A phone or mail app's own footer, which says nothing about the person.
const APP_FOOTER =
  /\b(sent from my [a-z ]{2,30}|get outlook for (ios|android)|sent from (outlook|yahoo mail|mail for windows)[a-z ]*)\b/g;

/** True when the reply's own words are only a request to stop emailing, with at most a sign-off and a name. */
export function isOptOutOnly(excerpt: string | undefined): boolean {
  if (!excerpt) return false;
  const words = withoutLeadIn(normalise(excerpt));
  if (!words) return false;
  const phrase = BY_LENGTH.find((candidate) => words === candidate || words.startsWith(`${candidate} `));
  if (!phrase) return false;
  return isSignOffOnly(words.slice(phrase.length).trim());
}

/**
 * A mail app's own Unsubscribe button: it emails the sender with the subject "unsubscribe" and an empty or
 * machine-written body (List-Unsubscribe mailto, campaign-email-builder.ts).
 */
export function isUnsubscribeSubject(subject: string | undefined): boolean {
  const words = normalise(subject ?? '').replace(/^(re|fw|fwd) /, '');
  return words === 'unsubscribe' || words === 'opt out' || words === 'remove';
}

const BY_LENGTH = [...new Set(OPT_OUT_PHRASES)].sort((a, b) => b.length - a.length);
const LEAD_INS_BY_LENGTH = [...LEAD_INS].sort((a, b) => b.length - a.length);

// Only a lead-in followed by more words is skipped: "No" alone is an answer, not a request to stop.
function withoutLeadIn(words: string): string {
  const leadIn = LEAD_INS_BY_LENGTH.find((candidate) => words.startsWith(`${candidate} `));
  return leadIn ? words.slice(leadIn.length).trim() : words;
}

function isSignOffOnly(rest: string): boolean {
  if (!rest) return true;
  const signOff = SIGN_OFFS.find((candidate) => rest === candidate || rest.startsWith(`${candidate} `));
  const name = (signOff ? rest.slice(signOff.length) : rest).trim();
  if (!name) return true;
  const nameWords = name.split(' ');
  return nameWords.length <= NAME_WORDS_MAX && nameWords.every((word) => /^[a-z][a-z'-]*$/.test(word));
}

/** Lower case, apostrophes dropped ("don't" → "dont"), the app footer removed, punctuation as spaces. */
function normalise(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[’']/g, '')
      .replace(APP_FOOTER, ' ')
      .replace(/[^a-z\s-]+/g, (match) => (/\d/.test(match) ? ' 0 ' : ' '))
      // A dash between words ("GDPR - remove me") is punctuation; one inside a word ("opt-out") is kept.
      .replace(/(^|\s)-+(?=\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
