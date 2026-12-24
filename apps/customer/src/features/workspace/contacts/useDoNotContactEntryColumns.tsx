'use client';

import Button from '@leadoko/ui/components/ui/Button';
import { CellText, type Column } from '@leadoko/ui/components/ui/Table';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useState } from 'react';
import { removeDoNotContactEntry } from '../data/doNotContactApi';
import { workspaceKeys } from '../data/queryKeys';
import type { DoNotContactEntry } from '../data/types';

/** The entry and what it blocks, then Remove, which asks in place before it lets anyone be emailed again. */
export function useDoNotContactEntryColumns(): Column<DoNotContactEntry>[] {
  const [asking, setAsking] = useState<string | null>(null);

  const remove = useAction({
    run: (entryId: string) => removeDoNotContactEntry(entryId),
    invalidates: [workspaceKeys.doNotContact(), workspaceKeys.contacts()],
    success: 'Removed. We may email them again.',
    failure: 'Couldn’t remove it.',
    onSuccess: () => setAsking(null),
  });

  return [
    {
      key: 'value',
      header: 'Website or email',
      cell: (e) => (
        <CellText title={e.value} detail={e.kind === 'site' ? 'Everyone at this business' : 'Just this person'} />
      ),
    },
    {
      key: 'remove',
      header: 'Remove',
      align: 'right',
      cell: (e) =>
        asking === e.id ? (
          <span className="inline-flex flex-wrap items-center justify-end gap-2">
            <span className="text-muted text-sm">We may email them again.</span>
            <Button variant="ghost" size="sm" loading={remove.isPending} onClick={() => remove.mutate(e.id)}>
              Remove
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAsking(null)}>
              Keep
            </Button>
          </span>
        ) : (
          <TextButton onClick={() => setAsking(e.id)}>Remove</TextButton>
        ),
    },
  ];
}
