import type { ReactNode } from 'react';

type PageTitleProps = {
  title: ReactNode;
  children?: ReactNode;
  /** "Step 1 of 3" above the heading. */
  step?: string;
  /** The page's one main button, on the right. */
  action?: ReactNode;
};

/** Every app page opens with this: a big plain heading and one line saying what the page is for. */
export default function PageTitle({ title, children, step, action }: PageTitleProps) {
  const heading = (
    <div className="grid gap-1.5">
      {step ? <span className="font-mono font-medium text-brand-strong text-sm">{step}</span> : null}
      <h1
        tabIndex={-1}
        className="font-heading font-semibold text-[clamp(24px,2.8vw,30px)] leading-[1.15] outline-none"
      >
        {title}
      </h1>
      {children ? <p className="max-w-[64ch] text-base text-muted">{children}</p> : null}
    </div>
  );

  if (!action) return heading;

  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      {heading}
      {action}
    </div>
  );
}
