'use client';

import { GoogleLogo, MicrosoftLogo } from '@leadoko/ui/components/icons';
import PickRow from './PickRow';
import type { SeedView } from './seedViews';

const mark = (text: string) => <span className="font-bold font-heading text-xl">{text}</span>;

/** The first screens: which provider, then (for each) just one seed or a whole company. Mirrors the customer flow. */
export default function SeedPick({
  view,
  onGo,
}: {
  view: 'pick' | 'google' | 'microsoft';
  onGo: (view: SeedView) => void;
}) {
  if (view === 'google' || view === 'microsoft') {
    const google = view === 'google';
    return (
      <div className="grid gap-3.5">
        <p className="text-[15px] text-muted">How many seed accounts are you adding?</p>
        <PickRow
          mark={mark('1')}
          title="Just one"
          detail={
            google ? 'Takes about two minutes. Works for any Gmail address.' : 'Sign in with Microsoft. Takes a minute.'
          }
          onClick={() => onGo(google ? 'gmail' : 'outlook')}
        />
        <PickRow
          mark={mark('⌂')}
          title="The whole company"
          pill="Best for 5 or more"
          detail={`Your ${google ? 'Google' : 'Microsoft'} admin says yes once, then you tick the seed accounts you want.`}
          onClick={() => onGo(google ? 'grant_google' : 'grant_microsoft')}
        />
      </div>
    );
  }

  return (
    <>
      <p className="text-[15px] text-muted">
        Connect one of Leadoko’s own seed inboxes. They only receive, open, reply and rescue from spam for warm-up, and
        never send campaigns.
      </p>
      <div className="grid gap-3">
        <PickRow
          mark={<GoogleLogo />}
          title="Google"
          detail="Gmail or Google Workspace"
          onClick={() => onGo('google')}
        />
        <PickRow
          mark={<MicrosoftLogo />}
          title="Microsoft"
          detail="Outlook, Hotmail or Microsoft 365"
          onClick={() => onGo('microsoft')}
        />
      </div>
    </>
  );
}
