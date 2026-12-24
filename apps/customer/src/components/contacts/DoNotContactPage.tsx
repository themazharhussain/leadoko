'use client';

import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber, formatShortDate } from '@leadoko/ui/utils/format';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { listDoNotContactLists } from '@/api/doNotContactApi';
import { workspaceKeys } from '@/api/queryKeys';
import type { DoNotContactList } from '@/types/types';
import AddContactsModal from './AddContactsModal';
import ContactsHeader from './ContactsHeader';
import DoNotContactCheck from './DoNotContactCheck';

const COLUMNS: Column<DoNotContactList>[] = [
  {
    key: 'name',
    header: 'List',
    cell: (l) => (
      <CellText
        title={l.name}
        detail={`${formatNumber(l.entries)} ${l.entries === 1 ? 'entry' : 'entries'} · ${l.how} · ${formatShortDate(l.addedAt)}`}
      />
    ),
  },
];

/** Check one website or address, then every do not contact list. */
export default function DoNotContactPage() {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const list = usePagedList({ queryKey: workspaceKeys.doNotContact(), fetchPage: listDoNotContactLists, search });
  const openList = (listId: string) => router.push(ROUTES.doNotContactList(listId));

  return (
    <>
      <ContactsHeader />
      <DoNotContactCheck onOpenList={openList} />
      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find a list' }}
        active={Boolean(search)}
        onReset={() => setSearch('')}
        actions={<TextButton onClick={() => setUploading(true)}>Upload a list</TextButton>}
      />
      <PagedTable
        caption="Do not contact lists"
        hideHeader
        list={list}
        columns={COLUMNS}
        rowId={(l) => l.id}
        onOpen={(l) => openList(l.id)}
        empty={
          search
            ? { title: 'No list matches', text: 'Check the spelling.', art: 'search' }
            : { title: 'No lists yet', text: 'Upload your customers so we never email them.', art: 'blocked' }
        }
      />
      <p className="text-muted text-sm">
        We check these before every email we send, from every campaign. Nobody on them is ever emailed.
      </p>
      {uploading ? <AddContactsModal start="do-not-contact" onClose={() => setUploading(false)} /> : null}
    </>
  );
}
