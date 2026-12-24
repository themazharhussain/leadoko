'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Chip from '@leadoko/ui/components/ui/Chip';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Panel from '@leadoko/ui/components/ui/Panel';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useId, useState } from 'react';
import { getSendingPlan, saveSendingPlan } from '../../data/planApi';
import { workspaceKeys } from '../../data/queryKeys';
import { PLAN_CHIPS, planFor, WARMUP_DAYS } from './planMath';

// Your plan (customer-email-accounts design, 12 Nov 2026): the customer says how many emails a day they want to
// send; we say exactly how many domains and email accounts to buy, where, and what happens after they link them.

export default function PlanPage() {
  const perDayId = useId();
  const { data } = useQuery({ queryKey: workspaceKeys.sendingPlan(), queryFn: getSendingPlan });
  const [typed, setTyped] = useState<string | null>(null);
  const save = useAction({
    run: saveSendingPlan,
    invalidates: [workspaceKeys.sendingPlan()],
    success: 'Your plan is saved.',
    failure: 'Sorry, the plan didn’t save. Try again.',
  });

  const perDay = data?.perDay ?? null;
  const plan = perDay ? planFor(perDay) : null;
  // What the box shows right now: what they typed, or the saved plan the box is prefilled with.
  const shown = typed !== null ? Number(typed) : (perDay ?? 0);

  return (
    <div className="grid content-start gap-5">
      <Panel className="grid gap-5 p-6">
        <div>
          <h2 className="font-bold font-heading text-xl">How many emails a day do you want to send?</h2>
          <p className="mt-1 text-muted">We’ll tell you exactly how many domains and email accounts to get.</p>
        </div>

        <Field htmlFor={perDayId} label="Emails a day">
          <div className="flex flex-wrap gap-2">
            <Input
              id={perDayId}
              type="number"
              min={40}
              step={10}
              inputMode="numeric"
              value={typed ?? (perDay ? String(perDay) : '')}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="For example 1,000"
              className="max-w-[220px]"
            />
            <Button onClick={() => save.mutate(shown)} disabled={!shown || shown < 40} loading={save.isPending}>
              Get my plan
            </Button>
          </div>
        </Field>
        <div className="flex flex-wrap gap-2">
          {PLAN_CHIPS.map((amount) => (
            <Chip
              key={amount}
              pressed={perDay === amount && typed === null}
              onClick={() => {
                setTyped(null);
                save.mutate(amount);
              }}
            >
              {formatNumber(amount)} a day
            </Chip>
          ))}
        </div>

        {plan && perDay ? (
          <>
            <div className="grid overflow-hidden rounded-xl border border-line bg-panel sm:grid-cols-3">
              <PlanFact k="Domains to buy" v={String(plan.domains)} s="3 email accounts on each" first />
              <PlanFact k="Email accounts to buy" v={String(plan.accounts)} s="40 emails a day each, plus spares" />
              <PlanFact k="Ready to send in" v={`${WARMUP_DAYS} days`} s="we warm them up for you" />
            </div>
            <ol className="m-0 grid list-none p-0">
              <PlanStep n={1} title={`Buy ${plan.domains} domain${plan.domains > 1 ? 's' : ''}`}>
                Use names like your business but never your main website, for example getyourcompany.com or
                yourcompanyhq.com. Any domain seller works, such as{' '}
                <a className="font-bold underline" href="https://porkbun.com" target="_blank" rel="noopener noreferrer">
                  Porkbun
                </a>{' '}
                or{' '}
                <a
                  className="font-bold underline"
                  href="https://www.namecheap.com"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Namecheap
                </a>
                .
              </PlanStep>
              <PlanStep n={2} title={`Create ${plan.accounts} email accounts on them`}>
                Google Workspace or Microsoft 365, up to 3 on each domain. Use real sounding names, like sam@ or ella@.
              </PlanStep>
              <PlanStep n={3} title="Link them to Leadoko">
                Click Link a Google account or Link a Microsoft account and sign in. We check each domain and start
                warming up straight away.
              </PlanStep>
              <PlanStep n={4} title="Wait for Ready">
                Warm up takes about {WARMUP_DAYS} days. Your campaigns start sending from each account as soon as it’s
                ready.
              </PlanStep>
            </ol>
          </>
        ) : null}
      </Panel>
    </div>
  );
}

function PlanStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-3 border-line border-t py-4 first:border-t-0">
      <span aria-hidden className="grid size-7 place-items-center rounded-full bg-hover font-bold text-sm">
        {n}
      </span>
      <div className="grid gap-0.5">
        <b className="text-[16px]">{title}</b>
        <p className="m-0 max-w-[75ch] text-[15px] text-muted">{children}</p>
      </div>
    </li>
  );
}

function PlanFact({ k, v, s, first = false }: { k: string; v: string; s: string; first?: boolean }) {
  return (
    <div className={`grid content-start gap-1 p-4 ${first ? '' : 'border-line border-t sm:border-t-0 sm:border-l'}`}>
      <span className="text-muted text-sm">{k}</span>
      <span className="font-bold font-heading text-[28px] leading-tight">{v}</span>
      <span className="text-muted text-sm">{s}</span>
    </div>
  );
}
