'use client';

import Brand from '@leadoko/ui/components/ui/Brand';
import { NavBadge } from '@leadoko/ui/components/ui/SidebarNav';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { SITE } from '@leadoko/ui/constants/site';
import { cn } from '@leadoko/ui/utils/cn';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import DemoInbox from './demo/DemoInbox';
import DemoSettings from './demo/DemoSettings';
import { DemoCampaigns, DemoContacts } from './demo/DemoTables';
import { DEMO_MAILBOXES, DEMO_REPLIES } from './demo/demoData';

type Place = 'interested' | 'campaigns' | 'contacts' | 'settings';

type PlaceInfo = { label: string; intro: string; view: () => ReactNode };

const PLACES: Record<Place, PlaceInfo> = {
  interested: {
    label: 'Interested',
    intro: 'People who want to talk to you. Reply to them here.',
    view: DemoInbox,
  },
  campaigns: {
    label: 'Campaigns',
    intro: 'Each campaign is one group of people you want to reach.',
    view: DemoCampaigns,
  },
  contacts: {
    label: 'Contacts',
    intro: 'Everyone your campaigns have found, plus anyone you’ve added yourself.',
    view: DemoContacts,
  },
  settings: {
    label: 'Settings',
    intro: 'Your plan, email accounts, invoices, team and business details.',
    view: DemoSettings,
  },
};

const wantToTalk = DEMO_REPLIES.filter((reply) => !reply.dealtWith).length;
const needHelp = DEMO_MAILBOXES.filter((mailbox) => mailbox.tone === 'critical').length;

/**
 * The customer dashboard with an example workspace, built from the app's own pieces so it looks the same.
 * The sidebar switches places in here; nothing leaves the page or needs a session.
 */
export default function AppShowcase() {
  const [place, setPlace] = useState<Place>('interested');
  const { label, intro, view: View } = PLACES[place];

  return (
    <figure className="relative z-10 ml-9 overflow-hidden rounded-xl border border-line bg-panel shadow-[0_40px_80px_-50px_rgba(0,0,0,0.55)] min-[860px]:ml-10 min-[1100px]:ml-[200px]">
      <div className="flex items-center justify-between gap-3 border-line border-b px-4 py-2.5 font-mono text-muted text-xs">
        <span>{SITE.appHost}</span>
        <Link href={ROUTES.signUp} className="font-bold text-ink no-underline hover:underline">
          Start free
        </Link>
      </div>

      <div className="grid h-[640px] grid-rows-[auto_minmax(0,1fr)] bg-canvas text-[15px] min-[700px]:grid-cols-[220px_minmax(0,1fr)] min-[700px]:grid-rows-1 min-[860px]:h-[700px]">
        {/* On phones the places sit in a row across the top instead of down the side. */}
        <aside className="flex flex-col gap-5 border-line border-b bg-panel px-3 py-2 min-[700px]:border-r min-[700px]:border-b-0 min-[700px]:py-5">
          <Brand size="sm" className="px-2.5 max-[699px]:hidden" />
          <nav aria-label="Example dashboard" className="flex gap-1 overflow-x-auto min-[700px]:grid">
            {(Object.keys(PLACES) as Place[]).map((key) => {
              const { label: name } = PLACES[key];
              const current = key === place;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={current}
                  onClick={() => setPlace(key)}
                  className={cn(
                    'flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full px-4 text-left font-bold',
                    current ? 'bg-ink text-canvas' : 'text-muted hover:bg-hover hover:text-ink'
                  )}
                >
                  {name}
                  {key === 'interested' ? <SideCount tone="hot" meaning="new" count={wantToTalk} /> : null}
                  {key === 'settings' ? (
                    <SideCount tone="attention" meaning="email accounts need your help" count={needHelp} />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="grid min-h-0 content-start gap-4 overflow-y-auto px-5 py-6 min-[860px]:px-8">
          <div className="grid gap-1">
            <h3 className="font-bold font-heading text-2xl leading-tight">{label}</h3>
            <p className="text-muted">{intro}</p>
          </div>
          <View />
        </div>
      </div>
      <figcaption className="border-line border-t px-4 py-2 font-mono text-[11px] text-muted">
        Example workspace. Names, clubs and companies are illustrative.
      </figcaption>
    </figure>
  );
}

function SideCount({ count, ...badge }: { tone: 'hot' | 'attention'; meaning: string; count: number }) {
  return (
    <span className="ml-auto">
      <NavBadge {...badge}>{count}</NavBadge>
    </span>
  );
}
