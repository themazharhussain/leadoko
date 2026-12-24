import { describe, expect, it } from 'vitest';
import { TOPIC_FOLDER_WORDS, TOPICS } from '../library/topics.js';
import { topicFolder } from './topic-folder.js';

const ids = Array.from({ length: 200 }, (_, i) => `mailbox-${i}`);

describe('topicFolder', () => {
  it('uses a British folder word for the topic, never "warm-up"', () => {
    for (const topic of TOPICS) {
      for (const id of ids.slice(0, 20)) {
        const folder = topicFolder(id, topic);
        expect(TOPIC_FOLDER_WORDS[topic]).toContain(folder);
        expect(folder.toLowerCase()).not.toContain('warm');
      }
    }
  });

  it('keeps one word per topic for a mailbox, but mailboxes differ', () => {
    expect(topicFolder('m1', 'finance')).toBe(topicFolder('m1', 'finance'));
    const words = new Set(ids.map((id) => topicFolder(id, 'finance')));
    expect(words.size).toBe(TOPIC_FOLDER_WORDS.finance.length);
  });

  it('files a conversation with no known topic under "general" words', () => {
    expect(TOPIC_FOLDER_WORDS.general).toContain(topicFolder('m1', undefined));
    expect(TOPIC_FOLDER_WORDS.general).toContain(topicFolder('m1', 'crypto'));
  });
});
