'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Chip from '@leadoko/ui/components/ui/Chip';
import Modal from '@leadoko/ui/components/ui/Modal';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { getSendingPlan, saveSendingPlan } from '../data/planApi';
import { workspaceKeys } from '../data/queryKeys';
import { PLAN_CHIPS, planFor, WARMUP_DAYS } from '../mailboxes/plan/planMath';
import { useSendingReadiness } from '../shared/queries';

// Before the first campaign (customer-email-accounts design): with no plan and no linked accounts, "New campaign"
// first asks how many emails a day they want, shows what to buy, and points at Your plan. Otherwise it just goes.

export default function NewCampaignGate() {
  const router = useRouter();
  const readiness = useSendingReadiness();
  const { data } = useQuery({ queryKey: workspaceKeys.sendingPlan(), queryFn: getSendingPlan });
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);

  const gated = data?.perDay == null && readiness === 'none';

  const go = () => {
    if (gated) setOpen(true);
    else router.push(ROUTES.newCampaign);
  };

  const showHow = async () => {
    if (picked) await saveSendingPlan(picked).catch(() => undefined);
    router.push(ROUTES.emailAccountsPlan);
  };

  const plan = picked ? planFor(picked) : null;
  return (
    <>
      <Button onClick={go}>New campaign</Button>
      {open ? (
        <Modal
          title="Before your first campaign"
          onClose={() => setOpen(false)}
          footer={
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Not now
            </Button>
          }
        >
          <p className="m-0">How many emails a day do you want to send? We’ll tell you what you need.</p>
          <div className="flex flex-wrap gap-2">
            {PLAN_CHIPS.map((amount) => (
              <Chip key={amount} pressed={picked === amount} onClick={() => setPicked(amount)}>
                {formatNumber(amount)} a day
              </Chip>
            ))}
          </div>
          {plan && picked ? (
            <div className="grid gap-3">
              <div className="grid grid-cols-3 gap-3">
                <GateFact k="Domains to buy" v={String(plan.domains)} />
                <GateFact k="Email accounts" v={String(plan.accounts)} />
                <GateFact k="Ready in" v={`${WARMUP_DAYS} days`} />
              </div>
              <div>
                <Button onClick={showHow}>Show me how</Button>
              </div>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}

function GateFact({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid content-start gap-0.5 rounded-xl bg-hover p-3">
      <span className="text-muted text-sm">{k}</span>
      <span className="font-bold font-heading text-[22px] leading-tight">{v}</span>
    </div>
  );
}
