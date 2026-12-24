'use client';

import { formatNumber } from '../../utils/format';

export type TickAction = { label: string; onClick: () => void; disabled?: boolean };

/** An "are you sure?" asked in the bar itself, never a browser popup. */
export type TickConfirm = {
  question: string;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
};

type TickBarProps = {
  /** Ticked rows, or null when every matching row is ticked. */
  count: number | null;
  /** Rows matching the filter, when known: "Tick all 132". */
  total?: number;
  /** Offered while only some rows are ticked: tick everything the filter matches. */
  onTickAll?: () => void;
  actions: readonly TickAction[];
  onClear: () => void;
  /** Shown instead of the actions while a risky one waits for a yes. */
  confirm?: TickConfirm | null;
};

const BAR_BUTTON =
  'min-h-10 rounded-[9px] border-[1.5px] border-canvas/40 px-3.5 font-bold text-[15px] hover:bg-canvas/15 disabled:opacity-50';

/** Floats above a list while rows are ticked: how many, and what to do with them. */
export default function TickBar({ count, total, onTickAll, actions, onClear, confirm }: TickBarProps) {
  const ticked = count ?? total;

  return (
    <div
      role="toolbar"
      aria-label="Ticked rows"
      className="fixed bottom-[calc(22px+env(safe-area-inset-bottom))] left-1/2 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl bg-ink py-2.5 pr-2.5 pl-[18px] text-[15px] text-canvas shadow-lift min-[901px]:left-[calc(50%+120px)] min-[901px]:max-w-[calc(100%-280px)]"
    >
      {confirm ? (
        <>
          <b role="alert" className="mr-2">
            {confirm.question}
          </b>
          <button type="button" disabled={confirm.busy} onClick={confirm.onYes} className={BAR_BUTTON}>
            {confirm.yes}
          </button>
          <button type="button" onClick={confirm.onNo} className={BAR_BUTTON}>
            {confirm.no}
          </button>
        </>
      ) : (
        <>
          <b className="mr-2">
            {ticked === undefined ? 'Every matching row ticked' : `${formatNumber(ticked)} ticked`}
          </b>
          {count !== null && onTickAll ? (
            <button type="button" onClick={onTickAll} className="px-2 underline underline-offset-4">
              {total === undefined ? 'Tick all that match' : `Tick all ${formatNumber(total)}`}
            </button>
          ) : null}
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              disabled={action.disabled}
              onClick={action.onClick}
              className={BAR_BUTTON}
            >
              {action.label}
            </button>
          ))}
          <button type="button" onClick={onClear} className={BAR_BUTTON}>
            Untick all
          </button>
        </>
      )}
    </div>
  );
}
