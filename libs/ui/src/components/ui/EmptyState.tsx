import type { ReactNode } from 'react';
import { LogoMark } from '../icons';
import EmptyArt, { type EmptyArtName } from '../illustrations/EmptyArt';
import Panel from './Panel';

type EmptyStateProps = {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** The logo mark above the title, for a list that is empty because nothing has happened yet. */
  mark?: boolean;
  /** A drawing above the title for what this page holds (campaigns, people, inbox...). */
  art?: EmptyArtName;
};

/** What a list says when there is nothing in it, and the one thing to do about it. */
export default function EmptyState({ title, children, action, mark = false, art }: EmptyStateProps) {
  return (
    <Panel className="grid justify-items-center gap-2 border-dashed px-6 py-12 text-center text-muted shadow-none">
      {art ? <EmptyArt name={art} /> : mark ? <LogoMark className="size-10" /> : null}
      <h2 className="mt-1 font-heading font-semibold text-ink text-lg">{title}</h2>
      {children ? <p className="max-w-[46ch] text-[15px]">{children}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </Panel>
  );
}
