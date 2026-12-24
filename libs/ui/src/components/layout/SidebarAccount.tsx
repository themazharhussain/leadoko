'use client';

import { type ReactNode, useState } from 'react';
import { ChevronDownIcon } from '../icons';
import Avatar from '../ui/Avatar';
import ModeToggle from '../ui/ModeToggle';
import Popover from '../ui/Popover';

type SidebarAccountProps = {
  name: string;
  /** Under the name: the workspace, or the person's role. */
  detail: ReactNode;
  /** The menu's links: help, sign out. */
  links: ReactNode;
};

/** Who is signed in, at the foot of the sidebar. Opens a menu upwards with the account's links and the theme. */
export default function SidebarAccount({ name, detail, links }: SidebarAccountProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover
      open={open}
      onClose={() => setOpen(false)}
      above
      className="w-full"
      trigger={
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-2.5 rounded-md p-2 text-left hover:bg-hover"
        >
          <Avatar name={name} />
          <span className="grid min-w-0 flex-1 text-[13px] leading-[1.3]">
            <b className="truncate font-medium">{name}</b>
            <span className="truncate text-muted text-xs">{detail}</span>
          </span>
          <ChevronDownIcon className="size-4 rotate-180 text-muted" />
        </button>
      }
    >
      <div role="menu" className="grid gap-0.5">
        {links}
        <div className="mt-0.5 flex items-center justify-between border-line border-t px-2.5 pt-1.5 pb-0.5 text-muted text-sm">
          Theme
          <ModeToggle />
        </div>
      </div>
    </Popover>
  );
}
