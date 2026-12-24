'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import Drawer from '@leadoko/ui/components/ui/Drawer';
import FactList from '@leadoko/ui/components/ui/FactList';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { getWorkspace } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';
import type { WorkspaceRow } from '../data/types';
import { tagProps, WORKSPACE_PLAN_STATE } from '../shared/words';
import { joinedWords, mailboxWords, paymentWords, planWords, signInWords, usageWords } from './customer/customerWords';
import SeeDashboardButton from './customer/SeeDashboardButton';

/** A quick look while scanning the list; everything else is on the customer's page. */
export default function WorkspaceDrawer({ workspace, onClose }: { workspace: WorkspaceRow; onClose: () => void }) {
  const query = useQuery({
    queryKey: adminKeys.workspace(workspace.id),
    queryFn: () => getWorkspace(workspace.id),
  });
  const subtitle = workspace.domain
    ? `${workspace.domain} · ${joinedWords(workspace.createdAt)}`
    : joinedWords(workspace.createdAt);

  return (
    <Drawer title={workspace.name} subtitle={subtitle} onClose={onClose}>
      <QueryState query={query} failure="We couldn’t load this workspace">
        {(detail) => (
          <>
            <div>
              <StatusTag {...tagProps(WORKSPACE_PLAN_STATE[detail.state])} />
            </div>
            <FactList
              variant="plain"
              facts={[
                { term: 'Owner', detail: detail.owner ? detail.owner.name || detail.owner.email : 'No owner' },
                { term: 'Last sign-in', detail: signInWords(detail.owner?.lastSignInAt ?? null) },
                { term: 'Plan', detail: planWords(detail) },
                ...(paymentWords(detail) ? [{ term: 'Payment', detail: paymentWords(detail) }] : []),
                { term: 'Used this month', detail: usageWords(detail) },
                { term: 'Email accounts', detail: mailboxWords(detail) },
                { term: 'Campaigns', detail: `${formatNumber(detail.campaignsRunning)} running` },
                {
                  term: 'Interested',
                  detail: `${formatNumber(workspace.interested)} waiting for a reply`,
                },
              ]}
            />
          </>
        )}
      </QueryState>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href={ROUTES.adminWorkspace(workspace.id)} size="sm" onClick={onClose}>
          View details
        </ButtonLink>
        <SeeDashboardButton workspace={workspace} />
      </div>
    </Drawer>
  );
}
