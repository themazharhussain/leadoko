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
    <div className="grid gap-3">
      {step ? <span className="font-bold text-muted">{step}</span> : null}
      <h1 tabIndex={-1} className="font-bold font-heading text-[clamp(26px,3.4vw,32px)] leading-[1.1] outline-none">
        {title}
      </h1>
      {children ? <p className="text-[17px] text-muted">{children}</p> : null}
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
