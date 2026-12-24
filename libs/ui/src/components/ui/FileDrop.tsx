'use client';

import { type DragEvent, type ReactNode, useId, useState } from 'react';
import { cn } from '../../utils/cn';

type FileDropProps = {
  /** File types the picker offers, e.g. ".csv,.txt". */
  accept: string;
  /** Gets the file's text once it's read. */
  onText: (text: string, fileName: string) => void;
  title: ReactNode;
  children?: ReactNode;
};

/** A dashed box to drop a file on, or click to choose one. Reads it as text in the browser. */
export default function FileDrop({ accept, onText, title, children }: FileDropProps) {
  const id = useId();
  const [over, setOver] = useState(false);

  const read = (file: File | undefined) => {
    if (file) void file.text().then((text) => onText(text, file.name));
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    read(event.dataTransfer.files[0]);
  };

  return (
    <label
      htmlFor={id}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn(
        'grid cursor-pointer justify-items-center gap-1 rounded-xl border-2 border-dashed px-4 py-[26px] text-center hover:border-muted',
        over ? 'border-ink' : 'border-line'
      )}
    >
      <b>{title}</b>
      {children ? <span className="text-muted text-sm">{children}</span> : null}
      <input
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => read(event.target.files?.[0])}
      />
    </label>
  );
}
