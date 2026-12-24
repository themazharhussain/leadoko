import { GoogleLogo, MicrosoftLogo } from '@leadoko/ui/components/icons';
import Meter from '@leadoko/ui/components/ui/Meter';
import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';
import { DEMO_MAILBOXES, type DemoMailbox } from './demo/demoData';
import { PictureWindow } from './StepCard';

const WARM_UP_DAYS = 30;
const DAYS = Array.from({ length: WARM_UP_DAYS }, (_, index) => index + 1);

/** A picture of accounts that are sending: how many each has sent today. */
export function SendingGlimpse() {
  return (
    <PictureWindow title="Sent today" aside="Example">
      <AccountRows
        accounts={DEMO_MAILBOXES.filter((account) => account.tone === 'good')}
        aside={(account) => `${account.sentToday} of ${account.limit}`}
        detail={(account) => (
          <Meter value={account.sentToday / account.limit} label={`${account.sentToday} of ${account.limit} sent`} />
        )}
      />
    </PictureWindow>
  );
}

/** A picture of new accounts warming up, one tick for each of the 30 days. */
export function WarmUpGlimpse() {
  return (
    <PictureWindow title="Getting ready" aside="Example">
      <AccountRows
        accounts={DEMO_MAILBOXES.filter((account) => account.warmUpDay !== undefined)}
        aside={({ warmUpDay = 0 }) => `${WARM_UP_DAYS - warmUpDay} days left`}
        detail={({ warmUpDay = 0 }) => (
          <span role="img" aria-label={`Day ${warmUpDay} of ${WARM_UP_DAYS}`} className="flex gap-[3px]">
            {DAYS.map((day) => (
              <i key={day} className={cn('h-5 flex-1 rounded-[2px]', day <= warmUpDay ? 'bg-ink' : 'bg-line')} />
            ))}
          </span>
        )}
      />
    </PictureWindow>
  );
}

type AccountRowsProps = {
  accounts: readonly DemoMailbox[];
  aside: (account: DemoMailbox) => string;
  detail: (account: DemoMailbox) => ReactNode;
};

function AccountRows({ accounts, aside, detail }: AccountRowsProps) {
  return (
    <ul>
      {accounts.map((account) => {
        const Logo = account.via === 'Google' ? GoogleLogo : MicrosoftLogo;
        return (
          <li key={account.address} className="grid gap-3 border-line border-b px-5 py-4 last:border-b-0">
            <span className="flex items-center gap-2.5">
              <Logo className="size-[18px] shrink-0" />
              <b className="min-w-0 flex-1 truncate">{account.address}</b>
              <span className="shrink-0 text-muted text-sm tabular-nums">{aside(account)}</span>
            </span>
            {detail(account)}
          </li>
        );
      })}
    </ul>
  );
}
