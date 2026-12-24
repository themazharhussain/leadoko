'use client';

import Panel from '@leadoko/ui/components/ui/Panel';
import SegmentedControl from '@leadoko/ui/components/ui/SegmentedControl';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Table, { type Column } from '@leadoko/ui/components/ui/Table';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import {
  DEMO_CAMPAIGNS,
  DEMO_CONTACTS,
  DEMO_MAILBOXES,
  type DemoCampaign,
  type DemoContact,
  type DemoMailbox,
} from './demoData';

const CAMPAIGN_COLUMNS: readonly Column<DemoCampaign>[] = [
  {
    key: 'name',
    header: 'Campaign',
    cell: (c) => (
      <span className="grid py-2">
        <b>{c.name}</b>
        <span className="text-muted text-sm">{c.who}</span>
      </span>
    ),
  },
  { key: 'state', header: 'Status', cell: (c) => <StatusTag tone={c.tone}>{c.state}</StatusTag> },
  { key: 'emailed', header: 'Emailed', align: 'right', wideOnly: true, cell: (c) => formatNumber(c.emailed) },
  {
    key: 'talk',
    header: 'Interested',
    align: 'right',
    cell: (c) => (c.talk ? <StatusTag tone="hot">{c.talk}</StatusTag> : <span className="text-muted">0</span>),
  },
];

const MAILBOX_COLUMNS: readonly Column<DemoMailbox>[] = [
  {
    key: 'address',
    header: 'Email account',
    cell: (m) => (
      <span className="grid py-2">
        <b className="[overflow-wrap:anywhere]">{m.address}</b>
        <span className="text-muted text-sm">{m.via}</span>
      </span>
    ),
  },
  { key: 'state', header: 'Status', cell: (m) => <StatusTag tone={m.tone}>{m.state}</StatusTag> },
  {
    key: 'today',
    header: 'Sent today',
    align: 'right',
    wideOnly: true,
    cell: (m) => (m.limit ? `${m.sentToday} of ${m.limit}` : <span className="text-muted">None</span>),
  },
];

/** A table in the white card the app's lists sit in. */
function DemoTable<T>(props: Parameters<typeof Table<T>>[0]) {
  return (
    <Panel className="overflow-hidden">
      <Table {...props} />
    </Panel>
  );
}

export function DemoCampaigns() {
  return (
    <DemoTable caption="Example campaigns" columns={CAMPAIGN_COLUMNS} rows={DEMO_CAMPAIGNS} rowId={(c) => c.name} />
  );
}

const CONTACT_COLUMNS: readonly Column<DemoContact>[] = [
  {
    key: 'who',
    header: 'Person',
    cell: (c) => (
      <span className="grid py-2">
        <b>{c.name}</b>
        <span className="text-muted text-sm">{c.email}</span>
      </span>
    ),
  },
  {
    key: 'org',
    header: 'Business',
    wideOnly: true,
    cell: (c) => <span className="text-muted text-sm">{`${c.role} at ${c.org}`}</span>,
  },
  {
    key: 'state',
    header: 'Where they’re up to',
    align: 'right',
    cell: (c) => <StatusTag tone={c.tone}>{c.state}</StatusTag>,
  },
];

const CONTACT_STATES = [...new Set(DEMO_CONTACTS.map((c) => c.state))];

/** Contacts with the status filters from the real page; each shows how many people it holds. */
export function DemoContacts() {
  const [state, setState] = useState('all');
  const rows = state === 'all' ? DEMO_CONTACTS : DEMO_CONTACTS.filter((c) => c.state === state);
  const countOf = (value: string) => DEMO_CONTACTS.filter((c) => c.state === value).length;

  return (
    <>
      <SegmentedControl
        variant="pills"
        label="Show"
        value={state}
        onChange={setState}
        options={[
          { value: 'all', label: 'Everyone', count: DEMO_CONTACTS.length },
          ...CONTACT_STATES.map((value) => ({ value, label: value, count: countOf(value) })),
        ]}
      />
      <DemoTable caption="Example contacts" columns={CONTACT_COLUMNS} rows={rows} rowId={(c) => c.email} />
    </>
  );
}

export function DemoMailboxes() {
  return (
    <DemoTable
      caption="Example email accounts"
      columns={MAILBOX_COLUMNS}
      rows={DEMO_MAILBOXES}
      rowId={(m) => m.address}
    />
  );
}
