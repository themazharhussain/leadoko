'use client';

import FacetedFilter, { withFilterCounts } from '@leadoko/ui/components/ui/FacetedFilter';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { saveFile } from '@leadoko/ui/utils/saveFile';
import { useState } from 'react';
import { downloadContacts, listContacts } from '@/api/contactsApi';
import { useCampaignChoices } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import type { Contact } from '@/types/types';
import ContactDrawer from './ContactDrawer';
import ContactStatus from './ContactStatus';
import ContactsHeader from './ContactsHeader';
import { CONTACT_FILTERS } from './contactWords';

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
  const [filter, setFilter] = useState('');
  const [campaign, setCampaign] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Contact | null>(null);
  const campaigns = useCampaignChoices();
  const list = usePagedList({
    queryKey: workspaceKeys.contacts(),
    fetchPage: listContacts,
    filters: { status: filter || undefined, campaign: campaign || undefined },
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
      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find someone' }}
        active={Boolean(filter || campaign || search)}
        onReset={() => {
          setFilter('');
          setCampaign('');
          setSearch('');
        }}
      >
        <FacetedFilter
          title="Status"
          options={withFilterCounts(CONTACT_FILTERS, list.counts)}
          value={filter}
          onChange={setFilter}
        />
        <FacetedFilter
          title="Campaign"
          searchable
          options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
          value={campaign}
          onChange={setCampaign}
        />
      </ListToolbar>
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
        empty={
          filter || campaign || search
            ? { title: 'Nobody matches', text: 'Check the spelling, or press Reset to see everyone.', art: 'search' }
            : {
                title: 'No contacts yet',
                text: 'People your campaigns find show up here, and so does anyone you add yourself.',
                art: 'people',
              }
        }
      />
      {open ? <ContactDrawer contact={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
