'use client';

import BackLink from '@leadoko/ui/components/ui/BackLink';
import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import Loading from '@leadoko/ui/components/ui/Loading';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatNumber, formatShortDate } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  deleteDoNotContactList,
  getDoNotContactList,
  listDoNotContactEntries,
  renameDoNotContactList,
} from '@/api/doNotContactApi';
import { workspaceKeys } from '@/api/queryKeys';
import RenameModal from '@/components/RenameModal';
import SettingsSection from '@/components/settings/SettingsSection';
import DoNotContactAddRow from './DoNotContactAddRow';
import { useDoNotContactEntryColumns } from './useDoNotContactEntryColumns';

/** One do not contact list: find, add or remove entries, rename it or delete it. */
export default function DoNotContactListPage({ listId }: { listId: string }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const keys = [workspaceKeys.doNotContact(), workspaceKeys.contacts()];
  const {
    data: list,
    error,
    refetch,
  } = useQuery({
    queryKey: workspaceKeys.doNotContactList(listId),
    queryFn: () => getDoNotContactList(listId),
  });
  const entries = usePagedList({
    queryKey: workspaceKeys.doNotContactList(listId),
    fetchPage: (params) => listDoNotContactEntries(listId, params),
    search,
  });
  const columns = useDoNotContactEntryColumns();

  const remove = useAction({
    run: () => deleteDoNotContactList(listId),
    invalidates: keys,
    success: 'List deleted.',
    failure: 'Couldn’t delete the list.',
    onSuccess: () => router.push(ROUTES.doNotContact),
  });

  if (error) return <LoadError title="We couldn’t load this list" error={error} onRetry={() => refetch()} />;
  if (!list) return <Loading />;

  const count = `${formatNumber(list.entries)} ${list.entries === 1 ? 'entry' : 'entries'}`;

  return (
    <>
      <BackLink href={ROUTES.doNotContact}>Do not contact</BackLink>
      <PageTitle
        title={list.name}
        action={
          <Button variant="ghost" onClick={() => setRenaming(true)}>
            Rename
          </Button>
        }
      >
        {count}. {list.how} on {formatShortDate(list.addedAt)}.
      </PageTitle>
      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find in this list' }}
        active={Boolean(search)}
        onReset={() => setSearch('')}
        actions={<DoNotContactAddRow listId={listId} />}
      />
      <PagedTable
        caption={list.name}
        hideHeader
        list={entries}
        columns={columns}
        rowId={(e) => e.id}
        empty={
          search
            ? {
                title: 'Nothing matches',
                text: 'Check the spelling, or type part of the website.',
                art: 'search' as const,
              }
            : { title: 'This list is empty', text: 'Add a website or email above.', art: 'blocked' as const }
        }
      />
      <SettingsSection title="Delete this list">
        {deleting ? (
          <ConfirmPanel
            title={`Delete ${list.name}?`}
            confirmLabel="Yes, delete it"
            busy={remove.isPending}
            onConfirm={() => remove.mutate()}
            onCancel={() => setDeleting(false)}
          >
            We may start emailing the {formatNumber(list.entries)} businesses and people on it.
          </ConfirmPanel>
        ) : (
          <>
            <p className="text-muted text-sm">Everyone on it can be emailed again by your campaigns.</p>
            <div>
              <Button variant="ghost" onClick={() => setDeleting(true)}>
                Delete list
              </Button>
            </div>
          </>
        )}
      </SettingsSection>
      {renaming ? (
        <RenameModal
          title="Rename list"
          name={list.name}
          save={(name) => renameDoNotContactList(listId, name)}
          invalidates={keys}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </>
  );
}
