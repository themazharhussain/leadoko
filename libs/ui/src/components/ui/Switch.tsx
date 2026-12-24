import type { ReactNode } from 'react';

type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  title: ReactNode;
  /** What on or off means right now. */
  note?: ReactNode;
};

/** An on/off row: the whole row is the label, the switch sits on the right. */
export default function Switch({ checked, onChange, disabled = false, title, note }: SwitchProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[10px] border-[1.5px] border-line p-4 has-disabled:cursor-default has-disabled:opacity-60">
      <span className="grid gap-0.5">
        <b>{title}</b>
        {note ? <span className="text-muted text-sm">{note}</span> : null}
      </span>
      <span className="relative h-7 w-12 shrink-0">
        <input
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="peer absolute inset-0 z-[1] m-0 cursor-pointer opacity-0"
        />
        <span className="absolute inset-0 rounded-full bg-line transition-colors peer-checked:bg-ok peer-focus-visible:outline-2 peer-focus-visible:outline-focus peer-focus-visible:outline-offset-2 after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-panel after:transition-transform after:content-[''] peer-checked:after:translate-x-5" />
      </span>
    </label>
  );
}
