import type { ReactNode } from 'react';

type ChoiceRowProps = {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
};

/** A big radio row: the whole row is the label, the border darkens when chosen. */
export default function ChoiceRow({ name, value, checked, onChange, children }: ChoiceRowProps) {
  return (
    <label className="flex min-h-[50px] cursor-pointer items-center gap-3 rounded-[10px] border-[1.5px] border-line px-4 has-checked:border-ink">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="size-[18px] shrink-0 accent-brand"
      />
      {children}
    </label>
  );
}
