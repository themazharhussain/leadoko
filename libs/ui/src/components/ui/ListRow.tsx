import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';
import { ChevronRightIcon } from '../icons';

type ListRowProps = {
  title: ReactNode;
  detail?: ReactNode;
  /** What sits on the right before the chevron: a status tag, a count, a button. */
  aside?: ReactNode;
  /** Opens the row's details; the whole row is the button. */
  onOpen?: () => void;
  label?: string;
};

/** One row of a card list: a bold line, a quiet line, something on the right, and a chevron when it opens. */
export default function ListRow({ title, detail, aside, onOpen, label }: ListRowProps) {
  const inner = (
    <>
      <span className="min-w-0">
        <b className="block truncate text-base">{title}</b>
        {detail ? <span className="block truncate text-muted text-sm">{detail}</span> : null}
      </span>
      {aside ?? <span />}
      {onOpen ? <ChevronRightIcon className="size-[18px] text-muted max-[760px]:hidden" /> : <span />}
    </>
  );
  const classes = cn(
    'grid w-full min-h-[72px] grid-cols-[minmax(0,1fr)_auto_24px] items-center gap-3.5 border-line/60 border-b px-5 py-3 text-left text-ink last:border-b-0 max-[760px]:grid-cols-[minmax(0,1fr)_auto] max-[760px]:px-4 max-[760px]:py-3.5',
    onOpen && 'cursor-pointer hover:bg-hover'
  );

  if (!onOpen) return <div className={classes}>{inner}</div>;
  return (
    <button type="button" onClick={onOpen} aria-label={label} className={classes}>
      {inner}
    </button>
  );
}

/** The card the rows sit in. */
export function RowList({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-xl border border-line bg-panel">{children}</div>;
}
