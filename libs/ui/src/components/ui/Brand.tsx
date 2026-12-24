import Link from 'next/link';
import { ROUTES } from '../../constants/routes';
import { SITE } from '../../constants/site';
import { cn } from '../../utils/cn';
import { LogoMark } from '../icons';

type BrandProps = {
  href?: string;
  /** `sm` in the app sidebar, `md` everywhere else. */
  size?: 'sm' | 'md';
  /** Hide the word on narrow app bars, keep the mark. */
  hideNameOnMobile?: boolean;
  className?: string;
};

export default function Brand({ href = ROUTES.home, size = 'md', hideNameOnMobile = false, className }: BrandProps) {
  return (
    <Link
      href={href}
      aria-label={`${SITE.name} home`}
      className={cn(
        'inline-flex items-center gap-2 font-heading font-semibold text-ink leading-none no-underline tracking-[-0.03em]',
        size === 'md' ? 'text-[18px]' : 'text-base',
        className
      )}
    >
      <LogoMark className={size === 'md' ? 'size-7' : 'size-6'} />
      <span className={cn(hideNameOnMobile && 'max-[820px]:hidden')}>{SITE.name}</span>
    </Link>
  );
}
