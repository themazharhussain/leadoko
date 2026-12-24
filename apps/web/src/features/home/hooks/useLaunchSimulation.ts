'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PROMPT, PREVIEW_PEOPLE, PREVIEW_REPLIES } from '../constants/content';
import { useKite } from '../kite/KiteContext';

/**
 * The hero's "Let it fly" preview. Nothing is searched or sent: the numbers are
 * derived from the prompt text so the same prompt always tells the same story.
 */

export type CampaignState = 'Starting' | 'Finding people' | 'Flying';
export type ExampleReply = { name: string; role: string; message: string };

export type Preview = {
  /** The prompt, capitalised, as the campaign's title. */
  title: string;
  state: CampaignState;
  organisations: number;
  people: number;
  /** How many of the four checklist steps are ticked. */
  stepsDone: number;
  /** True while the numbers should count up rather than appear. */
  counting: boolean;
  reply: ExampleReply | null;
};

/** When each beat of the animation happens, in milliseconds after "Let it fly". */
const TIMELINE = { organisations: 300, people: 950, verified: 1600, sending: 2200, delivered: 2600 } as const;

function hashText(text: string): number {
  let hash = 7;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

function storyFor(prompt: string) {
  const hash = hashText(prompt.toLowerCase());
  const organisations = 18 + (hash % 64);
  const person = PREVIEW_PEOPLE[hash % PREVIEW_PEOPLE.length];

  return {
    title: prompt.charAt(0).toUpperCase() + prompt.slice(1),
    organisations,
    people: Math.round(organisations * (1.3 + (hash % 6) / 10)),
    reply: { name: person.name, role: person.role, message: PREVIEW_REPLIES[hash % PREVIEW_REPLIES.length] },
  };
}

/** The finished state: everything found, ticked and flying, with the reply in. */
function finished(prompt: string): Preview {
  const story = storyFor(prompt);
  return { ...story, state: 'Flying', stepsDone: 4, counting: false };
}

export function useLaunchSimulation() {
  const kite = useKite();
  const [prompt, setPrompt] = useState<string>(DEFAULT_PROMPT);
  const [preview, setPreview] = useState<Preview>(() => finished(DEFAULT_PROMPT));
  const [running, setRunning] = useState(false);
  const timers = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const launch = useCallback(
    (text: string) => {
      const query = text.trim() || DEFAULT_PROMPT;
      const story = storyFor(query);
      clearTimers();
      setPrompt(query);

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setPreview(finished(query));
        return;
      }

      const at = (ms: number, change: (current: Preview) => Partial<Preview>) => {
        timers.current.push(window.setTimeout(() => setPreview((current) => ({ ...current, ...change(current) })), ms));
      };

      setRunning(true);
      setPreview({
        ...story,
        organisations: 0,
        people: 0,
        state: 'Finding people',
        stepsDone: 0,
        counting: true,
        reply: null,
      });
      kite.setLift(-90);
      kite.burst(2.4);

      at(TIMELINE.organisations, () => ({ organisations: story.organisations, stepsDone: 1 }));
      at(TIMELINE.people, () => ({ people: story.people, stepsDone: 2 }));
      at(TIMELINE.verified, () => ({ stepsDone: 3 }));
      at(TIMELINE.sending, () => ({ stepsDone: 4, state: 'Flying' }));
      timers.current.push(
        window.setTimeout(() => {
          kite.deliver(() => {
            setPreview((current) => ({ ...current, reply: story.reply, counting: false }));
            setRunning(false);
            kite.setLift(0);
          });
        }, TIMELINE.delivered)
      );
    },
    [clearTimers, kite]
  );

  return { prompt, setPrompt, preview, running, launch };
}
