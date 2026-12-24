import { ChevronRightIcon } from '@leadoko/ui/components/icons';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';

export type ProblemRow = { line: number; address?: string; reason: string };

/**
 * The rows of an import that did not go through: a box with a red edge with the count, closed by default, that opens to each
 * row's reason. The list scrolls inside the box, so the modal stays short however many rows there are.
 */
export default function ProblemBox({ title, rows }: { title: string; rows: readonly ProblemRow[] }) {
  if (!rows.length) return null;
  return (
    // Light on purpose: a white box with a red edge and title, so a long list never turns the modal red.
    <details className="group overflow-hidden rounded-xl border border-danger/25 bg-panel">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-danger-soft px-4 py-3 font-bold text-danger-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronRightIcon className="size-5 transition-transform group-open:rotate-90" />
      </summary>
      <ul className="grid max-h-60 gap-2.5 overflow-y-auto border-danger/25 border-t px-4 py-3 text-[15px]">
        {rows.map((row) => (
          <li key={row.line} className="flex items-start gap-2.5">
            <StatusTag>Row {row.line}</StatusTag>
            <span>
              {row.address ? <b>{row.address}: </b> : null}
              {row.reason}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
