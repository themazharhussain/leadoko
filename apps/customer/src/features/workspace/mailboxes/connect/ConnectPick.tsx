'use client';

// AtSignIcon goes back in this import with the "Something else" option below.
import { ArrowRightIcon, GoogleLogo, ListIcon, MicrosoftLogo } from '@leadoko/ui/components/icons';
import Loading from '@leadoko/ui/components/ui/Loading';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import PickRow from '../../shared/PickRow';
import { useConnectMethods } from '../../shared/queries';
import type { ConnectView } from './connectViews';

type ConnectPickProps = {
  view: 'pick' | 'google' | 'microsoft';
  onGo: (view: ConnectView) => void;
  /** Closes the window and opens Your plan, for people who have nothing to link yet. */
  onSeePlan?: () => void;
};

const mark = (text: string) => <span className="font-bold font-heading text-xl">{text}</span>;

/** The first screens: where they send from, then (for Google and Microsoft) just one or the whole team. Only switched-on ways show. */
export default function ConnectPick({ view, onGo, onSeePlan }: ConnectPickProps) {
  const query = useConnectMethods();
  const methods = query.data;
  if (query.error) return <LoadError title="We couldn’t load the ways to connect" error={query.error} />;
  if (!methods) return <Loading />;

  if (view === 'google' || view === 'microsoft') {
    const google = view === 'google';
    const team = google ? methods.googleWorkspace.enabled : methods.microsoftOrg;
    return (
      <div className="grid gap-3.5">
        <p className="text-[15px] text-muted">How many email accounts are you adding?</p>
        <PickRow
          mark={mark('1')}
          title="Just one"
          detail={
            google ? 'Takes about two minutes. Works for any Gmail address.' : 'Sign in with Microsoft. Takes a minute.'
          }
          onClick={() => onGo(google ? 'gmail' : 'outlook')}
        />
        {team ? (
          <PickRow
            mark={mark('⌂')}
            title="My whole team"
            pill="Best for 5 or more"
            detail={`Your ${google ? 'Google' : 'Microsoft'} admin says yes once, then you tick the email accounts you want.`}
            onClick={() => onGo(google ? 'grant_google' : 'grant_microsoft')}
          />
        ) : null}
      </div>
    );
  }

  return (
    <>
      <p className="text-[15px] text-muted">
        Sign in with the email account you want Leadoko to send from. We never see your password.
      </p>
      <div className="grid gap-3">
        <PickRow
          mark={<GoogleLogo />}
          title="Google"
          detail="Gmail or Google Workspace"
          onClick={() => onGo('google')}
        />
        {methods.microsoft ? (
          <PickRow
            mark={<MicrosoftLogo />}
            title="Microsoft"
            detail="Outlook, Hotmail or Microsoft 365"
            onClick={() => onGo('microsoft')}
          />
        ) : null}
        {/* Hidden for now: DigitalOcean blocks the SMTP ports these providers send on (6 Nov 2026).
        {methods.otherProviders.enabled ? (
          <PickRow
            mark={<AtSignIcon className="size-[22px]" />}
            title="Something else"
            detail="Zoho, GoDaddy, Yahoo and others"
            onClick={() => onGo('server')}
          />
        ) : null}
        */}
        {methods.bulkImport.enabled ? (
          <PickRow
            mark={<ListIcon className="size-[22px]" />}
            title="Bulk import"
            detail="Many email accounts at once, from a CSV file. Not for Microsoft 365."
            onClick={() => onGo('bulk')}
          />
        ) : null}
      </div>
      {onSeePlan ? (
        <p className="mt-1 text-muted text-sm">
          Don’t have them yet?{' '}
          <button type="button" className="inline-flex items-center gap-1 font-bold underline" onClick={onSeePlan}>
            See what to buy
            <ArrowRightIcon className="size-3.5" />
          </button>
        </p>
      ) : null}
    </>
  );
}
