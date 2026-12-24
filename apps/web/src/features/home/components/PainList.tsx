import { PAIN_POINTS } from '../constants/content';

/** "Sound familiar?": the four chores, then the turn. */
export default function PainList() {
  return (
    <>
      <ul className="grid gap-3">
        {PAIN_POINTS.map((pain) => (
          <li
            key={pain}
            className="grid grid-cols-[30px_minmax(0,1fr)] items-start gap-3 text-lg text-muted before:mt-[13px] before:h-0.5 before:w-3 before:bg-muted before:opacity-60 before:content-['']"
          >
            {pain}
          </li>
        ))}
      </ul>
      <p className="max-w-[26ch] font-bold font-heading text-[clamp(24px,2.6vw,32px)] leading-[1.2] tracking-[-0.02em]">
        Leadoko does all of it for you. <em className="text-red not-italic">You just say who.</em>
      </p>
    </>
  );
}
