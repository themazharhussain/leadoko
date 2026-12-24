import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

type BentoCardProps = {
  title: string;
  text: string;
  children: ReactNode;
  className?: string;
};

/** One feature card: a title, a line of text and a small live picture. Gets a faint violet glow on hover. */
export default function BentoCard({ title, text, children, className }: BentoCardProps) {
  return (
    <article
      className={cn(
        'group relative grid content-between gap-6 overflow-hidden rounded-xl border border-line bg-panel p-5 transition-colors duration-300 hover:border-line-focus min-[600px]:p-6',
        className
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 [background:radial-gradient(60%_70%_at_50%_0%,rgb(91_61_245/0.12),transparent_70%)] group-hover:opacity-100"
      />
      <div className="relative grid max-w-[44ch] gap-2">
        <h3 className="font-heading font-semibold text-lg">{title}</h3>
        <p className="text-[15px] text-muted">{text}</p>
      </div>
      <div className="relative">{children}</div>
    </article>
  );
}
