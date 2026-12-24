'use client';

import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatNumber } from '@leadoko/ui/utils/format';
import { saveFile } from '@leadoko/ui/utils/saveFile';
import { useQuery } from '@tanstack/react-query';
import { workspaceKeys } from '../data/queryKeys';
import { getInboxStatsCsv, getOverview } from '../data/statsApi';
import type { SentSplit } from '../data/types';

// The spreadsheet covers the last 30 days; each account's own panel lets the customer pick 7, 30 or 90.
const SPREADSHEET_DAYS = 30;

const split = (label: string, sent?: SentSplit) => ({
  label,
  value: sent ? formatNumber(sent.cold + sent.warmup) : '–',
  note: sent ? `${formatNumber(sent.cold)} to people, ${formatNumber(sent.warmup)} warm-up` : undefined,
});

/** How many emails went out from every account today, this week and this month, with every account's numbers to download. */
export default function MailboxStats() {
  const overview = useQuery({ queryKey: workspaceKeys.overview(), queryFn: getOverview });
  const download = useAction({
    run: async () =>
      saveFile(await getInboxStatsCsv(SPREADSHEET_DAYS), `leadoko-email-accounts-${SPREADSHEET_DAYS}-days.csv`),
    invalidates: [],
    failure: 'Couldn’t download the spreadsheet.',
  });

  return (
    <div className="grid gap-2">
      <StatStrip
        stats={[
          split('Sent today', overview.data?.today),
          split('This week', overview.data?.thisWeek),
          split('This month', overview.data?.thisMonth),
        ]}
      />
      <div className="text-right text-sm">
        <TextButton onClick={() => download.mutate()} disabled={download.isPending}>
          Download every account’s numbers (last {SPREADSHEET_DAYS} days)
        </TextButton>
      </div>
    </div>
  );
}
