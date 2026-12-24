import Link from 'next/link';
import type { ComponentProps } from 'react';
import { cn } from '../../utils/cn';

/** Shared look of the small round links and buttons at the foot of a dashboard sidebar. */
export const FOOTER_LINK_CLASSES =
  'inline-flex min-h-[38px] items-center rounded-full px-3 font-bold text-[15px] text-muted leading-none no-underline hover:bg-hover hover:text-ink';

/** "Get help", "Open the app": a small link in the sidebar footer. */
export default function FooterLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cn(FOOTER_LINK_CLASSES, className)} {...props} />;
}
