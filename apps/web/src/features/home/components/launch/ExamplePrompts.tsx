'use client';

import { ArrowRightIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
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
    <fieldset className="min-w-0">
      <legend className="mb-3 w-full text-center text-[15px] text-white">Try one of these</legend>
      <div className="grid justify-items-center gap-2.5">
        {EXAMPLE_PROMPTS.map((prompt) => (
          <Button
            key={prompt}
            variant="paper"
            onClick={() => tryPrompt(prompt)}
            className="border-transparent px-5 shadow-lift max-[360px]:text-[15px]"
          >
            {prompt}
            <ArrowRightIcon />
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
