import { describe, expect, it } from 'vitest';
import { VERSION_TRIAL_PEOPLE } from '../sending/limits.js';
import { pickVersion, wordingFor, wordingsOf } from './email-versions.js';

const step = {
  subject: 'A subject',
  body: 'A body',
  versions: [
    { subject: 'B subject', body: 'B body' },
    { subject: 'C subject', body: 'C body' },
  ],
};

describe('email versions', () => {
  it('reads version A from the step itself, then B and C', () => {
    expect(wordingsOf(step).map((wording) => wording.subject)).toEqual(['A subject', 'B subject', 'C subject']);
    expect(wordingsOf({ subject: 'Only', body: 'one' })).toHaveLength(1);
  });

  it('gives a reminder with fewer versions than the person has its version A', () => {
    expect(wordingFor(step, 1).body).toBe('B body');
    expect(wordingFor({ subject: '', body: 'Reminder' }, 2).body).toBe('Reminder');
  });

  it('shares new people evenly while any version is still in its trial', () => {
    expect(
      pickVersion([
        { people: 3, replied: 3 },
        { people: 2, replied: 0 },
        { people: 2, replied: 0 },
      ])
    ).toBe(1);
    expect(
      pickVersion([
        { people: 0, replied: 0 },
        { people: 0, replied: 0 },
      ])
    ).toBe(0);
  });

  it('after the trial, gives every new person the version with the best reply rate', () => {
    const trial = VERSION_TRIAL_PEOPLE;
    const results = [
      { people: trial, replied: 2 },
      { people: trial * 2, replied: 10 },
      { people: trial, replied: 4 },
    ];
    expect(pickVersion(results)).toBe(1);
  });

  it('keeps one version when there is only one', () => {
    expect(pickVersion([{ people: 500, replied: 1 }])).toBe(0);
    expect(pickVersion([])).toBe(0);
  });
});
