'use client';

import Button from '@leadoko/ui/components/ui/Button';
import VoiceInput from '@leadoko/ui/components/ui/VoiceInput';
import { type FormEvent, useId } from 'react';
import { LAUNCH_FORM_ID, useLaunch } from './LaunchProvider';

const PROMPT_MAX_LENGTH = 90;

/** "Who do you want to reach?" Type it or say it, then let it fly. Nothing is sent. */
export default function LaunchForm() {
  const { prompt, setPrompt, running, launch } = useLaunch();
  const uid = useId();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    launch(prompt);
  };

  return (
    <form id={LAUNCH_FORM_ID} autoComplete="off" onSubmit={handleSubmit} className="mt-2 grid max-w-[600px] gap-3">
      <label htmlFor={`${uid}who`} className="font-bold text-base">
        Who do you want to reach?
      </label>

      <div className="flex items-start gap-2 rounded-[28px] border border-line-focus bg-panel p-2 focus-within:outline-2 focus-within:outline-focus focus-within:outline-offset-2 max-[520px]:flex-col max-[520px]:items-stretch">
        <VoiceInput
          id={`${uid}who`}
          statusId={`${uid}voice`}
          value={prompt}
          onValueChange={setPrompt}
          maxLength={PROMPT_MAX_LENGTH}
          className="min-h-12 border-transparent bg-transparent text-[17px] focus:border-transparent"
        />
        <Button type="submit" variant="kite" disabled={running}>
          Let it fly
        </Button>
      </div>

      <span className="text-muted text-sm">
        Try your own, typed or spoken. This is a preview, nothing gets sent. Works with Google Workspace and Microsoft
        365.
      </span>
    </form>
  );
}
