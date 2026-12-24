import { isTopic, TOPIC_FOLDER_WORDS } from '../library/topics.js';
import { diceFor } from '../shared/dice.js';

// The folder a seed files a warm-up email into (docs/warmup.md §4; docs/warmup-patterns.md, Topic folders): named after
// the conversation's topic, in this mailbox's own words, picked once and kept, so no folder name is shared across
// mailboxes and none of them says "warm-up". A conversation with no known topic goes under "general".

export function topicFolder(mailboxId: string, topic: string | undefined): string {
  const words = TOPIC_FOLDER_WORDS[topic && isTopic(topic) ? topic : 'general'];
  const index = Math.floor(diceFor(`${mailboxId}:folder:${topic ?? 'general'}`)() * words.length);
  return words[index] ?? words[0] ?? 'Read later';
}
