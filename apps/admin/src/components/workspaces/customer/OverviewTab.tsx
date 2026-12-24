'use client';

import Notice from '@leadoko/ui/components/ui/Notice';
import Panel, { PanelHeader } from '@leadoko/ui/components/ui/Panel';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import Table, { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { formatDateTime, formatNumber, formatPercent } from '@leadoko/ui/utils/format';
import PauseActions from '@/components/workspaces/PauseActions';
import type { WorkspaceDetail } from '@/types/types';
import { signInWords } from './customerWords';

type Member = WorkspaceDetail['members'][number];

const ROLE: Record<Member['role'], string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

const MEMBER_COLUMNS: Column<Member>[] = [
  { key: 'name', header: 'Person', cell: (m) => <CellText title={m.name || m.email} detail={m.name ? m.email : ''} /> },
  { key: 'role', header: 'Role', cell: (m) => ROLE[m.role] },
  { key: 'signin', header: 'Last sign-in', cell: (m) => signInWords(m.lastSignInAt) },
];

/** The customer at a glance: the numbers that matter, everyone in it, and pausing them. */
export default function OverviewTab({ detail }: { detail: WorkspaceDetail }) {
  const { used, allowance } = detail.usage;
  return (
    <>
      {detail.pause ? (
        <Notice>
          <b>Paused by {detail.pause.by}</b> on {formatDateTime(detail.pause.at)}: {detail.pause.reason}
        </Notice>
      ) : null}
      <StatStrip
        stats={[
          {
            label: 'Plan',
            value: detail.plan ? formatNumber(detail.plan.emailsPerMonth) : 'None',
            note: detail.plan?.onTrial ? 'free trial emails' : 'emails a month',
          },
          {
            label: 'Used this month',
            value: formatNumber(used),
            note: `${formatPercent(used, allowance)} of the plan`,
          },
          { label: 'Last sign-in', value: signInWords(detail.owner?.lastSignInAt ?? null), note: 'by the owner' },
          {
            label: 'Email accounts',
            value: formatNumber(detail.mailboxes),
            note: `${formatNumber(detail.domains)} ${detail.domains === 1 ? 'website' : 'websites'}`,
          },
        ]}
      />
      <Panel className="overflow-hidden">
        <PanelHeader title="People" aside={`${formatNumber(detail.members.length)} in this workspace`} />
        <Table
          caption="People"
          density="dense"
          columns={MEMBER_COLUMNS}
          rows={detail.members}
          rowId={(m) => m.userId}
        />
      </Panel>
      <div>
        <PauseActions workspaceId={detail.id} workspaceName={detail.name} paused={detail.state === 'paused'} />
      </div>
    </>
  );
}
