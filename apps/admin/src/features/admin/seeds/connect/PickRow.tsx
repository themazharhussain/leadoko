import { ChevronRightIcon } from '@leadoko/ui/components/icons';
import type { ReactNode } from 'react';

type PickRowProps = {
  /** The provider's logo or a line icon, in the square on the left. */
  mark: ReactNode;
  title: string;
  detail: string;
  /** A green word after the title, e.g. "Best for 5 or more". */
  pill?: string;
  onClick: () => void;
};

// A big row to pick one way forward. Copied from the customer connect flow: an admin area never imports workspace code.
export default function PickRow({ mark, title, detail, pill, onClick }: PickRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[74px] w-full items-center gap-4 rounded-xl border-[1.5px] border-line bg-panel px-[18px] py-3.5 text-left hover:border-ink"
    >
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[10px] border border-line text-ink">
        {mark}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <b className="text-[17px]">
          {title}
          {pill ? (
            <span className="ml-1.5 rounded-md bg-ok-soft px-2 py-0.5 align-[1px] font-bold text-[13px] text-ok">
              {pill}
            </span>
          ) : null}
        </b>
        <span className="text-muted text-sm leading-[1.45]">{detail}</span>
      </span>
      <ChevronRightIcon className="text-muted" />
    </button>
  );
}
