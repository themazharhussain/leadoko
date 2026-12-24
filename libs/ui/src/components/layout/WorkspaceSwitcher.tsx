'use client';

import { type ReactNode, useState } from 'react';
import { ChevronDownIcon } from '../icons';
import Avatar from '../ui/Avatar';
import Popover from '../ui/Popover';

type WorkspaceSwitcherProps = {
  /** The workspace (or the dashboard) the person is in. */
  name: string;
  /** Under the name: the plan, or what the dashboard is for. */
  detail?: ReactNode;
  /** The menu: a few links to places that belong to this workspace. */
  children: ReactNode;
};

/** The chip under the logo that says where you are, and opens a short menu for it. */
export default function WorkspaceSwitcher({ name, detail, children }: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="grid">
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        className="w-full"
        trigger={
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex w-full items-center gap-2.5 rounded-md border border-line bg-canvas p-2 text-left hover:border-line-focus"
          >
            <Avatar name={name} />
            <span className="grid min-w-0 flex-1 text-[13px] leading-[1.3]">
              <b className="truncate font-medium">{name}</b>
              {detail ? <span className="truncate text-muted text-xs">{detail}</span> : null}
            </span>
            <ChevronDownIcon className="size-4 text-muted" />
          </button>
        }
      >
        {/* A click on a link inside closes the menu, so the next page opens clean. */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: the links inside take the keys; this only closes the menu after one is followed. */}
        <div role="menu" className="grid gap-0.5" onClick={() => setOpen(false)}>
          {children}
        </div>
      </Popover>
    </div>
  );
}
