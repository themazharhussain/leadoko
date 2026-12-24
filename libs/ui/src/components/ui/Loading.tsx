import { cn } from '../../utils/cn';
import Spinner from './Spinner';

type LoadingProps = {
  /** Read out by screen readers while it shows. */
  label?: string;
  className?: string;
};

/**
 * Waiting for content whose shape we don't know yet (a form, a panel): one small spinner in the space the content
 * will take, shown only if the wait passes 300 ms. Lists use their own row-shaped skeleton instead.
 */
export default function Loading({ label = 'Loading', className }: LoadingProps) {
  return (
    <div className={cn('grid min-h-40 place-items-center text-muted', className)}>
      <span className="after-a-moment">
        <Spinner label={label} className="size-6" />
      </span>
    </div>
  );
}
