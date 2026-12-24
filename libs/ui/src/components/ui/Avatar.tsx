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
        'grid size-10 shrink-0 place-items-center rounded-full font-heading font-semibold text-sm leading-none',
        tone === 'hot' ? 'bg-brand-soft text-brand-strong' : 'bg-hover text-muted'
      )}
    >
      {initials(name)}
    </span>
  );
}
