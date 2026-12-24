import { cn } from '../../utils/cn';

/**
 * `solid` is the one main action on a screen (brand violet). `ghost` is everything else: a quiet outline that fills
 * on hover. `dark` is the main action where the brand colour would mean good news it isn't (the admin dashboard).
 * The public website uses round pills: `primary` for the main action, `outline` for the second one, and `light` /
 * `glass` on the dark hero and closing band.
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
  'inline-flex items-center justify-center gap-2 whitespace-nowrap border font-body font-semibold no-underline transition disabled:cursor-default disabled:opacity-50';

const HOVER = 'enabled:hover:brightness-[1.08] [&:not(button)]:hover:brightness-[1.08]';

const VARIANTS: Record<ButtonVariant, string> = {
  solid:
    'border-brand bg-brand text-white shadow-card enabled:hover:bg-brand-strong [&:not(button)]:hover:bg-brand-strong',
  ghost:
    'border-line bg-panel text-ink shadow-card enabled:hover:border-line-focus enabled:hover:bg-hover [&:not(button)]:hover:border-line-focus [&:not(button)]:hover:bg-hover',
  dark: `border-ink bg-ink text-canvas shadow-card ${HOVER}`,
  primary: `rounded-full border-2 border-brand bg-brand text-white shadow-[0_8px_24px_-8px_rgb(91_61_245/0.7)] ${HOVER}`,
  outline:
    'rounded-full border-2 border-line bg-panel text-ink enabled:hover:border-line-focus [&:not(button)]:hover:border-line-focus',
  light:
    'rounded-full border-2 border-white bg-white text-night enabled:hover:bg-white/90 [&:not(button)]:hover:bg-white/90',
  glass:
    'rounded-full border-2 border-white/25 bg-white/10 text-white backdrop-blur enabled:hover:bg-white/20 [&:not(button)]:hover:bg-white/20',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-9 rounded-lg px-3 text-sm',
  md: 'min-h-11 rounded-lg px-[18px] text-[15px]',
  lg: 'min-h-14 rounded-[10px] px-7 text-base',
};

/** Shared by <Button> and <ButtonLink> so a link styled as a button is pixel-identical. */
export function buttonClasses({ variant = 'solid', size = 'md', danger = false, className }: ButtonStyleProps): string {
  return cn(BASE, SIZES[size], VARIANTS[variant], danger && 'text-danger-ink', className);
}
