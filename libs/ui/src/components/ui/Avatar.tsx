import { cn } from '../../utils/cn';
import { initials } from '../../utils/format';

type AvatarProps = {
  name: string;
  /** `hot` for someone who wants to talk. */
  tone?: 'hot' | 'neutral';
};

/** A round badge with someone's initials. Decorative: the name is always written next to it. */
export default function Avatar({ name, tone = 'neutral' }: AvatarProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-full border border-line font-mono font-medium text-xs leading-none',
        tone === 'hot' ? 'border-brand/40 bg-brand-soft text-brand-strong' : 'bg-raised text-muted'
      )}
    >
      {initials(name)}
    </span>
  );
}
