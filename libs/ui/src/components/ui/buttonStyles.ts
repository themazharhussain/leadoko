import { cn } from '../../utils/cn';

/**
 * `solid` is the one main action on a screen (brand violet). `ghost` is everything else: a quiet outline that fills
 * on hover. `dark` is the main action where the brand colour would mean good news it isn't (the admin dashboard).
 * The public website uses `primary` (with a faint violet glow) for the main action and `outline` for the second one;
 * `light` / `glass` are for always-dark bands.
 */
export type ButtonVariant = 'solid' | 'ghost' | 'dark' | 'primary' | 'outline' | 'light' | 'glass';

/** `sm` inside cards and lists, `md` the default, `lg` beside a big input or as a page's main button. */
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonStyleProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Destructive: quiet red text, still a ghost button. */
  danger?: boolean;
  className?: string;
};

const BASE =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border font-body font-medium no-underline transition-colors disabled:cursor-default disabled:opacity-50';

const VARIANTS: Record<ButtonVariant, string> = {
  solid: 'border-brand bg-brand text-white enabled:hover:brightness-110 [&:not(button)]:hover:brightness-110',
  ghost:
    'border-line bg-transparent text-ink enabled:hover:border-line-focus enabled:hover:bg-hover [&:not(button)]:hover:border-line-focus [&:not(button)]:hover:bg-hover',
  dark: 'border-ink bg-ink text-canvas enabled:hover:opacity-90 [&:not(button)]:hover:opacity-90',
  primary:
    'border-brand bg-brand text-white shadow-[0_0_24px_-6px_rgb(91_61_245/0.8)] enabled:hover:brightness-110 [&:not(button)]:hover:brightness-110',
  outline:
    'border-line bg-transparent text-ink enabled:hover:border-line-focus enabled:hover:bg-hover [&:not(button)]:hover:border-line-focus [&:not(button)]:hover:bg-hover',
  light: 'border-white bg-white text-night enabled:hover:bg-white/90 [&:not(button)]:hover:bg-white/90',
  glass: 'border-white/15 bg-white/5 text-white enabled:hover:bg-white/10 [&:not(button)]:hover:bg-white/10',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 text-[13px]',
  md: 'min-h-9 px-3.5 text-sm',
  lg: 'min-h-11 px-5 text-[15px]',
};

/** Shared by <Button> and <ButtonLink> so a link styled as a button is pixel-identical. */
export function buttonClasses({ variant = 'solid', size = 'md', danger = false, className }: ButtonStyleProps): string {
  return cn(BASE, SIZES[size], VARIANTS[variant], danger && 'text-danger-ink', className);
}
