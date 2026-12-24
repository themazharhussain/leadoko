import type { ReactNode } from 'react';
import Avatar from '../ui/Avatar';

type SidebarAccountProps = {
  name: string;
  /** Under the name: the workspace, or the person's role. */
  detail: ReactNode;
  /** Small links under the card: help, sign out. */
  links: ReactNode;
};

/** Who is signed in, at the foot of the sidebar, with the account's small links under it. */
export default function SidebarAccount({ name, detail, links }: SidebarAccountProps) {
  return (
    <div className="grid gap-2.5">
      <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas p-2.5">
        <Avatar name={name} />
        <p className="grid min-w-0 text-sm leading-[1.3]">
          <b className="truncate font-semibold">{name}</b>
          <span className="truncate text-muted">{detail}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-1">{links}</div>
    </div>
  );
}
