import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

type BentoCardProps = {
  title: string;
  text: string;
  children: ReactNode;
  className?: string;
};

/** One feature card: a title, a line of text and a small live picture. Lifts with a soft glow on hover. */
export default function BentoCard({ title, text, children, className }: BentoCardProps) {
  return (
    <article
      className={cn(
        'group relative grid content-between gap-6 overflow-hidden rounded-3xl border border-line bg-panel p-6 transition-transform duration-300 hover:-translate-y-1 min-[600px]:p-7',
        className
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 [background:radial-gradient(60%_70%_at_50%_0%,rgb(91_61_245/0.14),transparent_70%)] group-hover:opacity-100"
      />
      <div className="relative grid max-w-[44ch] gap-2">
        <h3 className="font-heading font-semibold text-xl">{title}</h3>
        <p className="text-muted">{text}</p>
      </div>
      <div className="relative">{children}</div>
    </article>
  );
}
