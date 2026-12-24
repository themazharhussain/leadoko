'use client';

import { EXAMPLE_PROMPTS } from '../../constants/content';
import { LAUNCH_FORM_ID, useLaunch } from './LaunchProvider';

/** Tap an example and the hero preview runs it. */
export default function ExamplePrompts() {
  const { launch } = useLaunch();

  const tryPrompt = (prompt: string) => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById(LAUNCH_FORM_ID)
      ?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    launch(prompt);
  };

  return (
    <fieldset className="flex min-w-0 flex-wrap gap-2">
      <legend className="sr-only">Example prompts</legend>
      {EXAMPLE_PROMPTS.map((prompt) => (
        <button
          key={prompt}
          type="button"
          onClick={() => tryPrompt(prompt)}
          className="rounded-[3px] border border-string border-dashed bg-transparent px-2.5 py-1.5 text-ink text-sm hover:border-solid"
        >
          {prompt}
        </button>
      ))}
    </fieldset>
  );
}
