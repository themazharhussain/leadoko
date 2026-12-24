'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Drawer from '@leadoko/ui/components/ui/Drawer';
import FactList from '@leadoko/ui/components/ui/FactList';
import Notice from '@leadoko/ui/components/ui/Notice';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatDateTime } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import { checkDomain } from '../data/domainsApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Domain } from '../data/types';
import { DOMAIN_HEALTH } from './mailboxWords';
import NumberedSteps from './NumberedSteps';

const found = (yes: boolean, no = 'Missing') => (yes ? 'Found' : no);

/** One website address: all good, or the change to send to whoever looks after the website. */
export default function DomainDrawer({ domain: initial, onClose }: { domain: Domain; onClose: () => void }) {
  const [domain, setDomain] = useState(initial);
  const { dns } = domain;
  const good = domain.health === 'green';

  const check = useAction({
    run: () => checkDomain(domain.id),
    invalidates: [workspaceKeys.domains()],
    success: (result) =>
      result.dns.state === 'passing'
        ? 'All good now. Thank you.'
        : 'We checked. We can’t see it yet. It can take up to an hour, and we keep checking for you.',
    failure: 'Couldn’t check the records.',
    onSuccess: setDomain,
  });

  return (
    <Drawer
      title={domain.name}
      subtitle={good ? 'Set up correctly' : DOMAIN_HEALTH[domain.health].label}
      onClose={onClose}
    >
      {good ? (
        <Notice tone="good">
          <b>All good.</b> Nothing to do.
        </Notice>
      ) : (
        <>
          <p className="text-[17px]">
            Send these steps to whoever looks after your website. It takes about two minutes.
          </p>
          <NumberedSteps
            steps={[
              { title: `Sign in where you bought ${domain.name}, for example GoDaddy or 123 Reg.` },
              { title: 'Open the page called DNS and choose Add record.' },
              ...dns.problems.map((problem) => ({ title: problem })),
            ]}
          />
          <FactList
            facts={[
              { term: 'SPF', detail: found(dns.spf) },
              { term: 'DKIM', detail: found(dns.dkim, 'Not confirmed') },
              {
                term: 'DMARC',
                detail: dns.dmarc ? `Found${dns.dmarcPolicy ? `, ${dns.dmarcPolicy}` : ''}` : 'Missing',
              },
              { term: 'Last checked', detail: dns.checkedAt ? formatDateTime(dns.checkedAt) : 'Not yet' },
            ]}
          />
          <div>
            <Button size="sm" loading={check.isPending} onClick={() => check.mutate()}>
              I’ve done it, check now
            </Button>
          </div>
        </>
      )}
    </Drawer>
  );
}
