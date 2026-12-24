'use client';

import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import Toolbar from '@leadoko/ui/components/ui/Toolbar';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber, formatShortDate } from '@leadoko/ui/utils/format';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { listDoNotContactLists } from '../data/doNotContactApi';
import { workspaceKeys } from '../data/queryKeys';
import type { DoNotContactList } from '../data/types';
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
  const list = usePagedList({ queryKey: workspaceKeys.doNotContact(), fetchPage: listDoNotContactLists });
  const openList = (listId: string) => router.push(ROUTES.doNotContactList(listId));

  return (
    <>
      <ContactsHeader />
      <DoNotContactCheck onOpenList={openList} />
      <Toolbar>
        <h2 className="font-bold font-heading text-[19px]">Your lists</h2>
        <TextButton onClick={() => setUploading(true)}>Upload a list</TextButton>
      </Toolbar>
      <PagedTable
        caption="Do not contact lists"
        hideHeader
        list={list}
        columns={COLUMNS}
        rowId={(l) => l.id}
        onOpen={(l) => openList(l.id)}
        empty={{ title: 'No lists yet', text: 'Upload your customers so we never email them.', art: 'blocked' }}
      />
      <p className="text-muted text-sm">
        We check these before every email we send, from every campaign. Nobody on them is ever emailed.
      </p>
      {uploading ? <AddContactsModal start="do-not-contact" onClose={() => setUploading(false)} /> : null}
    </>
  );
}
