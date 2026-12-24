'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Notice from '@leadoko/ui/components/ui/Notice';
import Panel from '@leadoko/ui/components/ui/Panel';
import SearchInput from '@leadoko/ui/components/ui/SearchInput';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import Table, { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useDebouncedValue } from '@leadoko/ui/hooks/useDebouncedValue';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { addDoNotContact, checkDoNotContact } from '../data/doNotContactApi';
import { workspaceKeys } from '../data/queryKeys';
import type { DoNotContactCheck as Check, DoNotContactReason } from '../data/types';

const BLOCKED_BY: Record<DoNotContactReason, string> = {
  manual: 'It’s on your list.',
  partner: 'It’s on your list.',
  unsubscribe: 'They opted out of your emails.',
  bounce: 'Their email bounced.',
  no_thanks: 'They said no thanks.',
};

type Similar = Check['similar'][number];

const SIMILAR_COLUMNS: Column<Similar>[] = [
  { key: 'value', header: 'Website or email', cell: (e) => <CellText title={e.value} detail={e.list.name} /> },
  {
    key: 'kind',
    header: 'Blocks',
    align: 'right',
    cell: (e) => <StatusTag>{e.kind === 'site' ? 'Whole business' : 'One person'}</StatusTag>,
  },
];

const TYPING_PAUSE_MS = 200;

/** Type a website or address: on a list already, or add it in one press. */
export default function DoNotContactCheck({ onOpenList }: { onOpenList: (listId: string) => void }) {
  const [typed, setTyped] = useState('');
  const value = useDebouncedValue(typed.trim(), TYPING_PAUSE_MS);
  const { data: check } = useQuery({
    queryKey: [...workspaceKeys.doNotContact(), 'check', value],
    queryFn: () => checkDoNotContact(value),
    enabled: Boolean(value),
  });

  const add = useAction({
    run: (entry: string) => addDoNotContact([entry]),
    invalidates: [workspaceKeys.doNotContact(), workspaceKeys.contacts()],
    success: (_, entry) => (entry.includes('@') ? `We won’t email ${entry}.` : `We won’t email anyone at ${entry}.`),
    failure: 'Couldn’t add it to do not contact.',
  });

  return (
    <Panel className="grid gap-3 p-5">
      <h2 className="font-bold font-heading text-[19px]">Check someone</h2>
      <p className="text-[15px] text-muted">
        Type a website or email address. We’ll tell you if they’re on one of your lists, and you can add them if not.
      </p>
      <SearchInput
        label="Website or email address"
        placeholder="For example smartertechnologies.com"
        value={typed}
        onChange={setTyped}
        className="max-w-none"
      />
      {value && check ? <Result check={check} adding={add.isPending} onAdd={() => add.mutate(check.value)} /> : null}
      {value && check?.similar.length ? (
        <Panel className="overflow-hidden">
          <Table
            caption="Close matches"
            hideHeader
            columns={SIMILAR_COLUMNS}
            rows={check.similar}
            rowId={(e) => e.id}
            onOpen={(e) => onOpenList(e.list.id)}
          />
        </Panel>
      ) : null}
    </Panel>
  );
}

function Result({ check, adding, onAdd }: { check: Check; adding: boolean; onAdd: () => void }) {
  const person = check.value.includes('@');
  if (check.match) {
    return (
      <Notice tone="good">
        <b>Yes, on your list.</b>{' '}
        {check.match.kind === 'site'
          ? `We never email anyone at ${check.match.value}`
          : `We never email ${check.match.value}`}
        .{' '}
        {check.match.list ? (
          <>
            It’s in{' '}
            <Link href={ROUTES.doNotContactList(check.match.list.id)} className="font-bold text-current">
              {check.match.list.name}
            </Link>
            .
          </>
        ) : (
          BLOCKED_BY[check.match.reason]
        )}
      </Notice>
    );
  }
  if (check.valid) {
    return (
      <Notice
        tone="quiet"
        action={
          <Button size="sm" loading={adding} onClick={onAdd}>
            {person ? 'Never email them' : 'Never email this business'}
          </Button>
        }
      >
        <b className="text-ink">Not on your list.</b> We may email {person ? 'them' : `people at ${check.value}`}.
      </Notice>
    );
  }
  if (check.similar.length) return null;
  return (
    <Notice tone="quiet">
      Nothing matches yet. Type a whole website, like smartertechnologies.com, or an email address.
    </Notice>
  );
}
