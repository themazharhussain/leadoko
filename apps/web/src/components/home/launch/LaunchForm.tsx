'use client';

import Button from '@leadoko/ui/components/ui/Button';
import VoiceInput from '@leadoko/ui/components/ui/VoiceInput';
import { type FormEvent, useId } from 'react';
import { EXAMPLE_PROMPTS } from '@/constants/content';
import { useLaunch } from './LaunchProvider';

const PROMPT_MAX_LENGTH = 90;

/** "Who do you want to reach?" Type it or say it, then preview it. Nothing is sent. */
export default function LaunchForm() {
  const { prompt, setPrompt, running, launch } = useLaunch();
  const uid = useId();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    launch(prompt);
  };

  return (
    <form autoComplete="off" onSubmit={handleSubmit} className="grid gap-3">
      <label htmlFor={`${uid}who`} className="font-semibold text-ink text-sm">
        Who do you want to reach?
      </label>

      <div className="flex items-start gap-2 rounded-2xl border border-line bg-canvas p-1.5 focus-within:outline-2 focus-within:outline-focus focus-within:outline-offset-2 max-[520px]:flex-col max-[520px]:items-stretch">
        <VoiceInput
          id={`${uid}who`}
          statusId={`${uid}voice`}
          value={prompt}
          onValueChange={setPrompt}
          maxLength={PROMPT_MAX_LENGTH}
          className="min-h-11 border-transparent bg-transparent text-base focus:border-transparent"
        />
        <Button type="submit" variant="primary" size="sm" className="min-h-11 px-5" disabled={running}>
          Preview
        </Button>
      </div>

      <fieldset className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0" aria-label="Examples">
        {EXAMPLE_PROMPTS.map((example) => (
          <button
            key={example}
            type="button"
            disabled={running}
            onClick={() => launch(example)}
            className="rounded-full border border-line bg-panel px-3 py-1.5 text-muted text-xs transition-colors hover:border-brand hover:text-brand-strong disabled:opacity-50"
          >
            {example}
          </button>
        ))}
      </fieldset>
    </form>
  );
}
