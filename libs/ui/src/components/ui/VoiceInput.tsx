'use client';

import { useSpeechInput } from '../../hooks/useSpeechInput';
import { cn } from '../../utils/cn';
import { MicIcon } from '../icons';
import Input from './Input';
import TextArea from './TextArea';

type VoiceInputProps = {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  /** id for the status line under the field, so screen readers link the two. */
  statusId: string;
  placeholder?: string;
  maxLength?: number;
  /** A big box for a few sentences, the mic in its bottom corner. */
  multiline?: boolean;
  className?: string;
};

/** A text field with a mic inside it: type, or tap and just say it. */
export default function VoiceInput({
  value,
  onValueChange,
  statusId,
  multiline = false,
  className,
  ...props
}: VoiceInputProps) {
  const speech = useSpeechInput(value, onValueChange);
  const field = {
    ...props,
    value,
    autoComplete: 'off',
    'aria-describedby': statusId,
  };

  return (
    <div className="min-w-0 flex-1">
      <div className="relative">
        {multiline ? (
          <TextArea
            {...field}
            rows={5}
            onChange={(event) => onValueChange(event.target.value)}
            className={cn('min-h-[150px] pr-16 text-[17px]', className)}
          />
        ) : (
          <Input
            {...field}
            onChange={(event) => onValueChange(event.target.value)}
            className={cn('pr-16', className)}
          />
        )}
        <button
          type="button"
          onClick={speech.toggle}
          aria-pressed={speech.listening}
          aria-label={speech.listening ? 'Stop listening' : 'Speak instead of typing'}
          className={cn(
            'absolute grid place-items-center rounded-full hover:bg-hover hover:text-ink',
            multiline
              ? 'right-2.5 bottom-2.5 size-[50px] bg-hover text-ink'
              : 'top-1/2 right-1.5 size-[42px] -translate-y-1/2 text-muted',
            speech.listening &&
              "bg-brand-soft text-brand after:absolute after:inset-1 after:animate-[mic-pulse_1.2s_ease-out_infinite] after:rounded-full after:border-2 after:border-brand after:content-['']"
          )}
        >
          <MicIcon className={cn('stroke-[1.8]', multiline ? 'size-6' : 'size-[21px]')} />
        </button>
      </div>
      <span id={statusId} aria-live="polite" className="mt-2 block font-bold text-brand-strong text-sm empty:hidden">
        {speech.status}
      </span>
    </div>
  );
}
