'use client';

import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import SearchInput from '@leadoko/ui/components/ui/SearchInput';
import SegmentedControl, { withCounts } from '@leadoko/ui/components/ui/SegmentedControl';
import Select from '@leadoko/ui/components/ui/Select';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import Toolbar from '@leadoko/ui/components/ui/Toolbar';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { saveFile } from '@leadoko/ui/utils/saveFile';
import { useId, useState } from 'react';
import { downloadContacts, listContacts } from '../data/contactsApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Contact } from '../data/types';
import { useCampaignChoices } from '../shared/queries';
import ContactDrawer from './ContactDrawer';
import ContactStatus from './ContactStatus';
import ContactsHeader from './ContactsHeader';
import { CONTACT_FILTERS, type ContactFilter } from './contactWords';

const COLUMNS: Column<Contact>[] = [
  { key: 'who', header: 'Person', cell: (c) => <CellText title={c.name} detail={c.email} /> },
  {
    key: 'org',
    header: 'Business',
    wideOnly: true,
    cell: (c) => <span className="block truncate text-muted text-sm">{`${c.role} at ${c.org}`}</span>,
  },
  { key: 'status', header: 'Where they’re up to', align: 'right', cell: (c) => <ContactStatus contact={c} /> },
];

/** Everyone, filtered by where they're up to and which campaign found them. */
export default function ContactsPage() {
  const id = useId();
  const [filter, setFilter] = useState<ContactFilter>('all');
  const [campaign, setCampaign] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Contact | null>(null);
  const campaigns = useCampaignChoices();
  const list = usePagedList({
    queryKey: workspaceKeys.contacts(),
    fetchPage: listContacts,
    filters: { status: filter === 'all' ? undefined : filter, campaign: campaign || undefined },
    search,
  });

  const download = useAction({
    run: () => downloadContacts(list.filter),
    invalidates: [],
    failure: 'Couldn’t make the spreadsheet.',
    onSuccess: (csv) => saveFile(csv, 'leadoko-contacts.csv'),
  });

  return (
    <>
      <ContactsHeader />
      <Toolbar>
        <SegmentedControl
          variant="pills"
          label="Show"
          options={withCounts(CONTACT_FILTERS, list.counts)}
          value={filter}
          onChange={setFilter}
        />
      </Toolbar>
      <Toolbar>
        <SearchInput label="Find someone" value={search} onChange={setSearch} />
        <label htmlFor={id} className="sr-only">
          Campaign
        </label>
        <Select
          id={id}
          value={campaign}
          onChange={(event) => setCampaign(event.target.value)}
          className="w-auto min-w-[220px]"
        >
          <option value="">From every campaign</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Toolbar>
      <PagedTable
        caption="Contacts"
        hideHeader
        list={list}
        columns={COLUMNS}
        rowId={(c) => c.id}
        onOpen={setOpen}
        pagerLead={
          <TextButton disabled={download.isPending} onClick={() => download.mutate()}>
            Download this list
          </TextButton>
        }
        empty={{ title: 'Nobody matches', text: 'Check the spelling, or choose Everyone above.', art: 'search' }}
      />
      {open ? <ContactDrawer contact={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
