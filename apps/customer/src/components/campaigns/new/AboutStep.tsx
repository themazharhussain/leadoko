'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Chip from '@leadoko/ui/components/ui/Chip';
import Field from '@leadoko/ui/components/ui/Field';
import FormError from '@leadoko/ui/components/ui/FormError';
import Notice from '@leadoko/ui/components/ui/Notice';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import VoiceInput from '@leadoko/ui/components/ui/VoiceInput';
import { useEffect, useId, useState } from 'react';
import SettingsSection from '@/components/settings/SettingsSection';
import type { CampaignDraftMessage } from '@/types/types';
import GoodRequestTips from './GoodRequestTips';

const EXAMPLES = [
  'I sell organic skincare and want to get into independent beauty salons in Toronto. I’d like to speak to the owner and offer them a free sample box.',
  'Marketing managers at software companies anywhere in the world with 50 to 200 staff, about our video editing service.',
  'Owners of vegan cafés in Melbourne. We make barista oat milk and want to offer them a free case to try.',
] as const;

const THINK = [
  'Working out who you want to reach',
  'Finding businesses that match',
  'Naming your campaign and writing your first email',
] as const;
const TICK_EVERY_MS = 1400;

type AboutStepProps = {
  said: string;
  onSaid: (said: string) => void;
  thinking: boolean;
  error?: string;
  /** Leadoko's one question about what they wrote, or its polite no. */
  asked?: CampaignDraftMessage | null;
  onNext: () => void;
};

/** Step 1 of 3: say or type what the campaign is about, or start from an example. */
export default function AboutStep({ said, onSaid, thinking, error, asked, onNext }: AboutStepProps) {
  const id = useId();

  return (
    <>
      <PageTitle step="Step 1 of 3" title="Tell us about your campaign">
        Talk to Leadoko like you would to a friend. Who do you want to reach, where are they, and what are you offering?
        We’ll work out the rest.
      </PageTitle>
      {thinking ? (
        <Thinking said={said} />
      ) : (
        <SettingsSection>
          {asked ? (
            <Notice>
              {asked.outcome === 'question' ? (
                <>
                  <b>One question first.</b> {asked.message} Add your answer to what you wrote, then press Next.
                </>
              ) : (
                asked.message
              )}
            </Notice>
          ) : null}
          <Field
            htmlFor={`${id}said`}
            label={
              <>
                What’s this campaign about?
                <GoodRequestTips />
              </>
            }
            hint="For example: who they are, where they are, who you want to talk to, and what you’re offering."
          >
            <VoiceInput
              id={`${id}said`}
              statusId={`${id}status`}
              value={said}
              onValueChange={onSaid}
              placeholder="Tap the mic and just say it, or type here"
              multiline
            />
          </Field>
          <div className="grid gap-2">
            <span className="font-bold text-muted text-sm">Or start from one of these</span>
            <div className="flex flex-wrap gap-2.5">
              {EXAMPLES.map((example) => (
                <Chip key={example} onClick={() => onSaid(example)}>
                  {example.split(/[.,]/)[0]}
                </Chip>
              ))}
            </div>
          </div>
          <FormError message={error} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={onNext}>Next</Button>
          </div>
        </SettingsSection>
      )}
    </>
  );
}

// The design's thinking list: a grey dot to come, a small spinner now, a green tick when done.
const THINK_LINE = { done: 'text-ink', now: 'font-bold text-ink', next: 'text-muted' } as const;
const THINK_MARK = {
  done: 'bg-ok-soft text-ok',
  now: 'border-2 border-line border-t-brand bg-transparent animate-[spin_0.8s_linear_infinite] motion-reduce:animate-none',
  next: 'bg-hover',
} as const;

/** "Leadoko is thinking…": the three things it does, ticked off one by one while the answer comes. */
function Thinking({ said }: { said: string }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((current) => Math.min(current + 1, THINK.length - 1)), TICK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <SettingsSection title="Leadoko is thinking…">
      <output aria-live="polite" className="grid gap-2.5">
        <ul className="m-0 grid list-none gap-3 p-0">
          {THINK.map((line, index) => {
            const state = index < tick ? 'done' : index === tick ? 'now' : 'next';
            return (
              <li key={line} className={`flex items-center gap-3 text-[16px] ${THINK_LINE[state]}`}>
                <span
                  aria-hidden="true"
                  className={`grid size-[26px] flex-none place-items-center rounded-full font-bold text-[13px] ${THINK_MARK[state]}`}
                >
                  {state === 'done' ? '✓' : ''}
                </span>
                {line}
              </li>
            );
          })}
        </ul>
        <p className="text-muted text-sm">“{said}”</p>
      </output>
    </SettingsSection>
  );
}
