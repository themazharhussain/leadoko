import { CloseIcon } from '@leadoko/ui/components/icons';
import { PAIN_POINTS } from '../constants/content';

/** "Sound familiar?": the four chores. */
export default function PainList() {
  return (
    <ul className="mt-10 grid gap-x-16 border-line border-t min-[860px]:mt-14 min-[860px]:grid-cols-2">
      {PAIN_POINTS.map((pain) => (
        <li key={pain} className="flex items-start gap-3.5 border-line border-b py-5 text-lg text-muted leading-normal">
          <CloseIcon className="mt-1 size-[18px]" />
          {pain}
        </li>
      ))}
    </ul>
  );
}
