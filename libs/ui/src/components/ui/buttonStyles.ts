import { cn } from '../../utils/cn';

/**
 * `solid` is the one main action on a screen (kite red). `ghost` is everything
 * else: a quiet outline that fills on hover. `dark` is the main action where red
 * would mean good news it isn't (the admin dashboard).
 */
export type ButtonVariant = 'solid' | 'ghost' | 'dark';

/** `sm` inside cards and lists, `md` the default, `lg` beside a big input (the launch box). */
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonStyleProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Destructive: quiet red text, still a ghost button. */
  danger?: boolean;
  className?: string;
};

const BASE =
  'inline-flex items-center justify-center gap-2.5 whitespace-nowrap border-2 font-body font-bold no-underline transition disabled:cursor-default disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  solid: 'border-red bg-red text-white enabled:hover:brightness-[1.06] [&:not(button)]:hover:brightness-[1.06]',
  ghost: 'border-line bg-transparent text-ink enabled:hover:bg-hover [&:not(button)]:hover:bg-hover',
  dark: 'border-ink bg-ink text-canvas enabled:hover:brightness-[1.12] [&:not(button)]:hover:brightness-[1.12]',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-[38px] rounded-lg px-3.5 text-sm',
  md: 'min-h-12 rounded-[10px] px-[22px] text-base',
  lg: 'min-h-14 rounded-[10px] px-6 text-base',
};

/** Shared by <Button> and <ButtonLink> so a link styled as a button is pixel-identical. */
export function buttonClasses({ variant = 'solid', size = 'md', danger = false, className }: ButtonStyleProps): string {
  return cn(BASE, VARIANTS[variant], SIZES[size], danger && 'text-red-ink', className);
}
