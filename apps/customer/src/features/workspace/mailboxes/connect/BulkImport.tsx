'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Meter from '@leadoko/ui/components/ui/Meter';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getImport, startImport } from '../../data/importsApi';
import { workspaceKeys } from '../../data/queryKeys';
import ImportFile from './ImportFile';
import ModalActions from './ModalActions';
import ProblemBox from './ProblemBox';
import StepPills from './StepPills';

const POLL_MS = 2000;

/** Import a CSV of email accounts: checked first, then each row is connected in the background. */
export default function BulkImport({ onDone }: { onDone: () => void }) {
  const [runId, setRunId] = useState<string | null>(null);

  const start = useAction({
    run: (csv: string) => startImport(csv),
    invalidates: [],
    failure: 'Couldn’t start the import.',
    onSuccess: (run) => setRunId(run.id),
  });

  const run = useQuery({
    queryKey: workspaceKeys.importRun(runId ?? ''),
    queryFn: () => getImport(runId ?? ''),
    enabled: Boolean(runId),
    refetchInterval: (query) => (query.state.data?.status === 'finished' ? false : POLL_MS),
  });

  if (!runId) {
    return (
      <div className="grid gap-4">
        <StepPills labels={['Your file', 'Results']} at={1} />
        <ImportFile busy={start.isPending} onImport={(csv) => start.mutate(csv)} />
      </div>
    );
  }

  if (run.error) return <LoadError title="We couldn’t load this import" error={run.error} />;

  const result = run.data;
  const counts = result?.counts ?? {};
  const failed = result?.rows.filter((row) => row.reason) ?? [];
  const total = result?.rows.length ?? 0;
  const waiting = counts.queued ?? 0;
  const finished = result?.status === 'finished';

  return (
    <div className="grid gap-4">
      <StepPills labels={['Your file', 'Results']} at={2} />
      <h3 className="font-bold font-heading text-[19px]">
        {finished ? 'Finished' : `Connecting ${formatNumber(total - waiting)} of ${formatNumber(total)}`}
      </h3>
      {finished ? null : (
        <>
          <Meter value={total ? (total - waiting) / total : 0} label={`${total - waiting} of ${total} done`} />
          <p className="text-muted text-sm">
            This keeps going if you close this window. New email accounts appear in the list as they connect.
          </p>
        </>
      )}
      <StatStrip
        stats={[
          { label: 'Waiting', value: formatNumber(waiting), quiet: !waiting },
          { label: 'Connected', value: formatNumber((counts.connected ?? 0) + (counts.updated ?? 0)) },
          { label: 'Needs sign-in', value: formatNumber(counts.needs_sign_in ?? 0) },
          { label: 'Already here', value: formatNumber(counts.duplicate ?? 0) },
          { label: 'Failed', value: formatNumber((counts.failed ?? 0) + (counts.unsupported ?? 0)) },
        ]}
      />
      <ProblemBox
        title={`${formatNumber(failed.length)} ${failed.length === 1 ? 'email account' : 'email accounts'} didn’t connect`}
        rows={failed.map((row) => ({ line: row.line, address: row.address, reason: row.reason ?? '' }))}
      />
      <ModalActions>
        <Button variant="ghost" onClick={() => setRunId(null)}>
          Import another file
        </Button>
        <Button onClick={onDone}>Done</Button>
      </ModalActions>
    </div>
  );
}
