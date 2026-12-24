import { KITE_ATTR } from '../kite/selectors';

const STAR_FIELD = [
  '1.2px 1.2px at 12% 14%',
  '1px 1px at 28% 32%',
  '1.4px 1.4px at 47% 9%',
  '1px 1px at 63% 26%',
  '1.2px 1.2px at 81% 12%',
  '1px 1px at 92% 40%',
  '1px 1px at 37% 55%',
  '1.2px 1.2px at 6% 48%',
  '1px 1px at 72% 60%',
]
  .map((star) => `radial-gradient(${star}, #fff 50%, transparent 51%)`)
  .join(',');

/** The hero's backdrop, behind the kite and its line. Always night, whatever the page's mode. */
export default function NightSky() {
  return (
    <div {...{ [KITE_ATTR.horizon]: '' }} aria-hidden className="absolute inset-0 -z-10 bg-night">
      <div
        className="absolute inset-x-0 top-0 h-[900px] opacity-70 [mask-image:linear-gradient(#000,transparent)]"
        style={{ backgroundImage: STAR_FIELD }}
      />
      {/* In night mode the page below is dark too, so the sky fades into it instead of ending on an edge. */}
      <div className="absolute inset-x-0 bottom-0 h-[320px] bg-[linear-gradient(transparent,var(--sky))] opacity-0 dark:opacity-100" />
    </div>
  );
}
