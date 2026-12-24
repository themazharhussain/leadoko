'use client';

import { EyeIcon, EyeOffIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import FactList from '@leadoko/ui/components/ui/FactList';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { copyText } from '@leadoko/ui/utils/clipboard';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { getSeedLoginCode, getSeedZapmail, revealSeedPassword } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';

// A seed's sign-in details as Zapmail shows them. Each is fetched only when needed: the details when the panel opens,
// the password only on a press of the eye (and forgotten on hide), the code while the panel stays open.

const HIDDEN = '••••••••••••';

/** One sign-in value in a box, with its own buttons on the right. */
function ValueRow({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-canvas px-3.5 py-3">
      <span className="col-span-full font-bold text-muted text-sm">{label}</span>
      <code className="font-mono text-sm [overflow-wrap:anywhere]">{value}</code>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}

function PasswordRow({ seedId }: { seedId: string }) {
  const [password, setPassword] = useState<string | null>(null);
  const reveal = useAction({
    run: () => revealSeedPassword(seedId),
    invalidates: [],
    failure: 'Couldn’t show the password.',
    onSuccess: (result) => setPassword(result.password),
  });
  return (
    <ValueRow label="Password" value={password ?? HIDDEN}>
      {password ? (
        <>
          <Button variant="ghost" size="sm" onClick={() => copyText(password)}>
            Copy
          </Button>
          <Button variant="ghost" size="sm" aria-label="Hide password" onClick={() => setPassword(null)}>
            <EyeOffIcon width={18} height={18} />
          </Button>
        </>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          aria-label="Show password"
          loading={reveal.isPending}
          onClick={() => reveal.mutate()}
        >
          <EyeIcon width={18} height={18} />
        </Button>
      )}
    </ValueRow>
  );
}

function LoginCodeRow({ seedId }: { seedId: string }) {
  const code = useQuery({
    queryKey: adminKeys.seedLoginCode(seedId),
    queryFn: () => getSeedLoginCode(seedId),
    // A fresh code the moment this one runs out; never kept once the panel closes.
    refetchInterval: (query) => Math.max(1, query.state.data?.expiresInS ?? 30) * 1000,
    gcTime: 0,
  });
  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!code.data) return;
    setSecondsLeft(code.data.expiresInS);
    const timer = setInterval(() => setSecondsLeft((left) => Math.max(0, left - 1)), 1000);
    return () => clearInterval(timer);
  }, [code.data]);

  if (code.isError) return <ValueRow label="Login code" value="Couldn’t get the code. It will try again." />;
  return (
    <ValueRow label="Login code" value={code.data?.code ?? '······'}>
      {code.data ? (
        <>
          <span className="font-mono text-muted text-sm">{secondsLeft}s</span>
          <Button variant="ghost" size="sm" onClick={() => copyText(code.data.code)}>
            Copy
          </Button>
        </>
      ) : null}
    </ValueRow>
  );
}

/** Names, username, password behind the eye and the live login code, read from Zapmail for one seed. */
export default function SeedZapmailDetails({ seedId }: { seedId: string }) {
  const details = useQuery({ queryKey: adminKeys.seedZapmail(seedId), queryFn: () => getSeedZapmail(seedId) });
  return (
    <section className="grid gap-3">
      <h3 className="font-bold text-base">Sign-in details</h3>
      <QueryState query={details}>
        {(seed) =>
          seed.found ? (
            <>
              {seed.isAdmin ? (
                <div>
                  <StatusTag tone="info">Admin</StatusTag>
                </div>
              ) : null}
              <FactList
                variant="plain"
                facts={[
                  { term: 'First name', detail: seed.firstName || 'Not set' },
                  { term: 'Last name', detail: seed.lastName || 'Not set' },
                ]}
              />
              <ValueRow label="Username" value={seed.username}>
                <Button variant="ghost" size="sm" onClick={() => copyText(seed.username)}>
                  Copy
                </Button>
              </ValueRow>
              {seed.hasPassword ? <PasswordRow seedId={seedId} /> : null}
              {seed.hasLoginCode ? <LoginCodeRow seedId={seedId} /> : null}
            </>
          ) : (
            <p className="text-muted text-sm">
              This seed isn’t a Zapmail mailbox, so there are no sign-in details here.
            </p>
          )
        }
      </QueryState>
    </section>
  );
}
