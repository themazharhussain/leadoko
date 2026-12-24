'use client';

import Button from '@leadoko/ui/components/ui/Button';
import ListToolbar from '@leadoko/ui/components/ui/ListToolbar';
import PagedTable from '@leadoko/ui/components/ui/PagedTable';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { formatPer100 } from '@leadoko/ui/utils/format';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { workspaceKeys } from '@/api/queryKeys';
import { createTemplate, listTemplates } from '@/api/templatesApi';
import CampaignsTabs from '@/components/campaigns/CampaignsTabs';
import type { Template } from '@/types/types';

const total = (t: Template, key: 'sent' | 'replied') =>
  t.emails.reduce((sum, email) => sum + email.versions.reduce((inner, v) => inner + v[key], 0), 0);

const COLUMNS: Column<Template>[] = [
  {
    key: 'name',
    header: 'Saved email',
    cell: (t) => (
      <CellText
        title={t.name}
        detail={`${t.emails.length} ${t.emails.length === 1 ? 'email' : 'emails'} · ${
          t.usedBy.length ? `used by ${t.usedBy.map((c) => c.name).join(', ')}` : 'not used yet'
        }`}
      />
    ),
  },
  {
    key: 'how',
    header: 'How it’s doing',
    align: 'right',
    cell: (t) => (
      <span className="inline-flex items-center gap-2">
        {t.emails.some((email) => email.versions.length > 1) ? (
          <StatusTag tone="info">Testing versions</StatusTag>
        ) : null}
        {total(t, 'sent') ? (
          <span className="text-muted text-sm">
            <span className="tabular-nums">{formatPer100(total(t, 'replied'), total(t, 'sent'))}</span> in 100 reply
          </span>
        ) : null}
      </span>
    ),
  },
];

/** Emails people can reuse in any campaign, each with up to three versions. */
export default function SavedEmailsPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const list = usePagedList({ queryKey: workspaceKeys.templates(), fetchPage: listTemplates, search });

  const create = useAction({
    run: () => createTemplate('New saved email'),
    invalidates: [workspaceKeys.templates()],
    failure: 'Couldn’t make a new saved email.',
    onSuccess: (template) => router.push(ROUTES.savedEmail(template.id)),
  });

  return (
    <>
      <PageTitle
        title="Saved emails"
        action={
          <Button loading={create.isPending} onClick={() => create.mutate()}>
            New saved email
          </Button>
        }
      >
        Reuse them in any campaign, with up to three versions each.
      </PageTitle>
      <CampaignsTabs />
      <ListToolbar
        search={{ value: search, onChange: setSearch, label: 'Find a saved email' }}
        active={Boolean(search)}
        onReset={() => setSearch('')}
      />
      <PagedTable
        caption="Saved emails"
        list={list}
        columns={COLUMNS}
        rowId={(t) => t.id}
        onOpen={(t) => router.push(ROUTES.savedEmail(t.id))}
        empty={
          search
            ? { title: 'No saved email matches', text: 'Check the spelling.', art: 'search' }
            : { title: 'No saved emails yet', text: 'Press New saved email to write one.', art: 'emails' }
        }
      />
    </>
  );
}
