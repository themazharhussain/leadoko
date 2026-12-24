'use client';

import { useId } from 'react';
import { cn } from '../../utils/cn';
import { SearchIcon } from '../icons';
import Input from './Input';

type SearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  /** Said by screen readers and shown as the placeholder: "Find an email account". */
  label: string;
  /** A different placeholder, when an example helps more than the label. */
  placeholder?: string;
  className?: string;
};

/** The search box above a list. The list itself waits for a pause in typing before asking the server. */
export default function SearchInput({ value, onChange, label, placeholder, className }: SearchInputProps) {
  const id = useId();

  return (
    <div className={cn('relative min-w-[180px] max-w-[360px] flex-1', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
      <Input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder ?? label}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-8 py-1 pl-8 text-[13px]"
      />
    </div>
  );
}
