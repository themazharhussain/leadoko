import type { ReactNode } from 'react';
import { KiteMark } from '../icons';
import EmptyArt, { type EmptyArtName } from '../illustrations/EmptyArt';
import Panel from './Panel';

type EmptyStateProps = {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** The kite above the title, for a list that is empty because nothing has happened yet. */
  kite?: boolean;
  /** A drawing above the title for what this page holds (campaigns, people, inbox...). */
  art?: EmptyArtName;
};

/** What a list says when there is nothing in it, and the one thing to do about it. */
export default function EmptyState({ title, children, action, kite = false, art }: EmptyStateProps) {
  return (
    <Panel className="grid justify-items-center gap-2.5 px-5 py-11 text-center text-muted">
      {art ? <EmptyArt name={art} /> : kite ? <KiteMark className="h-10 w-[30px]" /> : null}
      <h2 className="font-bold font-heading text-[19px] text-ink">{title}</h2>
      {children ? <p>{children}</p> : null}
      {action}
    </Panel>
  );
}
