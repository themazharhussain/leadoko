import Panel from '@leadoko/ui/components/ui/Panel';
import type { ReactNode } from 'react';

/** One block on a settings page: a heading, an optional line, then its controls. */
export default function SettingsSection({
  title,
  note,
  children,
}: {
  /** Left out for a page's one main form. */
  title?: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <Panel className="grid gap-3.5 p-[22px] max-[760px]:px-5">
      {title ? <h2 className="font-bold font-heading text-[19px]">{title}</h2> : null}
      {note ? <p className="text-muted text-sm">{note}</p> : null}
      {children}
    </Panel>
  );
}
