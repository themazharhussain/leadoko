import { BEFORE_AFTER } from '../constants/content';

const rowGrid = 'grid gap-1.5 border-line border-b py-3.5 min-[860px]:grid-cols-2 min-[860px]:gap-6';

/** Doing outreach by hand vs with Leadoko, row by row. */
export default function CompareTable() {
  return (
    <table className="block border-line border-t" aria-label="Doing outreach by hand compared with Leadoko">
      <thead className="max-[859px]:hidden">
        <tr className={rowGrid}>
          <th scope="col" className="eyebrow text-left">
            Doing it yourself
          </th>
          <th scope="col" className="eyebrow text-left">
            With Leadoko
          </th>
        </tr>
      </thead>
      <tbody>
        {BEFORE_AFTER.map((row) => (
          <tr key={row.before} className={rowGrid}>
            <td className="grid grid-cols-[18px_minmax(0,1fr)] gap-2.5 text-[15px] text-muted before:mt-3 before:h-[1.5px] before:w-2.5 before:bg-muted before:opacity-60 before:content-[''] min-[860px]:text-[17px]">
              {row.before}
            </td>
            <td className="grid grid-cols-[18px_minmax(0,1fr)] gap-2.5 font-bold text-[17px] text-ink before:mt-[9px] before:size-2 before:rotate-45 before:bg-red before:content-['']">
              {row.after}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
