import Spinner from './Spinner';

type PageSpinnerProps = {
  /** Read out by screen readers while it shows: "Checking you’re signed in". */
  label: string;
};

/**
 * The ONE whole-page wait, for the moment before we know which page to show (signed in or not). Everything else
 * loads in place with Skeleton. Fills the screen on the page's own background, so nothing flashes behind it.
 */
export default function PageSpinner({ label }: PageSpinnerProps) {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas text-muted">
      <Spinner label={label} className="size-8 border-[3px] motion-reduce:animate-[spin_1.6s_linear_infinite]" />
    </div>
  );
}
