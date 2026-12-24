import { TickIcon } from '@leadoko/ui/components/icons';
import { BEFORE_AFTER } from '../constants/content';

const cell = 'px-6 text-left align-top max-[699px]:block min-[700px]:w-1/2 min-[700px]:px-9';
/** Leadoko's own column stands out from top to bottom. */
const ours = 'min-[700px]:bg-hover';

/** Doing outreach by hand vs with Leadoko, row by row. On phones each pair stacks. */
export default function CompareTable() {
  return (
    <div className="mt-10 overflow-hidden rounded-3xl border border-line bg-panel min-[860px]:mt-14">
      <table className="w-full max-[699px]:block" aria-label="Doing outreach by hand compared with Leadoko">
        <thead className="font-heading text-lg max-[699px]:sr-only">
          <tr>
            <th scope="col" className={`${cell} py-5 font-bold text-muted`}>
              Doing it yourself
            </th>
            <th scope="col" className={`${cell} ${ours} py-5 font-bold`}>
              With Leadoko
            </th>
          </tr>
        </thead>
        <tbody className="max-[699px]:block">
          {BEFORE_AFTER.map((row) => (
            <tr key={row.before} className="border-line border-t max-[699px]:block max-[699px]:first:border-t-0">
              <td className={`${cell} text-muted max-[699px]:pt-5 min-[700px]:py-5`}>{row.before}</td>
              <td className={`${cell} ${ours} font-bold max-[699px]:pt-1.5 max-[699px]:pb-5 min-[700px]:py-5`}>
                <span className="flex items-start gap-3">
                  <TickIcon className="mt-1 size-5 stroke-[2.2] text-brand-ink" />
                  {row.after}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
