'use client';

import { CloseIcon, ListIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import FileDrop from '@leadoko/ui/components/ui/FileDrop';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatNumber } from '@leadoko/ui/utils/format';
import { saveFile } from '@leadoko/ui/utils/saveFile';
import { useState } from 'react';
import { checkImport } from '../../data/importsApi';
import type { ImportCheck } from '../../data/types';
import { GOOGLE_APP_PASSWORDS, GOOGLE_TWO_STEP } from './googleLinks';
import InlineOutLink from './InlineOutLink';
import ModalActions from './ModalActions';
import ProblemBox from './ProblemBox';
import TickList from './TickList';

// The example file: the columns the import reads (backend IMPORT_COLUMNS), with one row of each kind.
const EXAMPLE_CSV = [
  'email,password,name,signature,imap_host,imap_port,smtp_host,smtp_port',
  'anna@yourcompany.com,abcd efgh ijkl mnop,Anna Smith,,,,,',
  'ben@yourcompany.com,app-password,Ben Jones,"Ben Jones\\nSales, Your Company",,,,',
  'sales@yourcompany.com,password,Sales Team,,mail.yourcompany.com,993,mail.yourcompany.com,465',
].join('\n');

const STEPS = [
  'Download the example and fill in one email account per row. Only email and password are needed.',
  <>
    Gmail and Google Workspace need an app password, not your normal password. Turn on{' '}
    <InlineOutLink href={GOOGLE_TWO_STEP}>2-Step Verification</InlineOutLink> first, then make one at{' '}
    <InlineOutLink href={GOOGLE_APP_PASSWORDS}>App passwords</InlineOutLink>.
  </>,
  'Other providers we don’t recognise: fill in the imap and smtp columns.',
  'Microsoft 365: use Sign in with Microsoft instead, it needs no password.',
  'Up to 500 at a time. Passwords are deleted once each account is connected.',
];

type ImportFileProps = { busy: boolean; onImport: (csv: string) => void };

/** Choose the CSV; every row is checked first, so the customer sees what will import and what to fix. */
export default function ImportFile({ busy, onImport }: ImportFileProps) {
  const [file, setFile] = useState<{ csv: string; name: string; check: ImportCheck } | null>(null);

  const check = useAction<{ csv: string; name: string }, ImportCheck>({
    run: ({ csv }) => checkImport(csv),
    invalidates: [],
    failure: 'Couldn’t read the file.',
    onSuccess: (result, { csv, name }) => setFile({ csv, name, check: result }),
  });

  return (
    <div className="grid gap-4">
      <TextButton onClick={() => saveFile(EXAMPLE_CSV, 'leadoko-email-accounts-example.csv')}>
        Download the example CSV
      </TextButton>
      <TickList items={STEPS} className="rounded-xl bg-welcome p-4" />
      {file ? (
        <ChosenFile name={file.name} rows={file.check.total} onClear={() => setFile(null)} />
      ) : (
        <FileDrop
          accept=".csv"
          title="Drop your CSV here, or click to choose it"
          onText={(csv, name) => check.mutate({ csv, name })}
        >
          Only .csv files, up to 500 rows.
        </FileDrop>
      )}
      {file ? <CheckResult check={file.check} /> : null}
      <ModalActions>
        <Button
          disabled={!file?.check.ready || check.isPending}
          loading={busy}
          onClick={() => file && onImport(file.csv)}
        >
          {file?.check.ready
            ? `Import ${formatNumber(file.check.ready)} ${file.check.ready === 1 ? 'email account' : 'email accounts'}`
            : 'Import'}
        </Button>
      </ModalActions>
    </div>
  );
}

function ChosenFile({ name, rows, onClear }: { name: string; rows: number; onClear: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
      <ListIcon className="size-[22px] flex-none text-muted" />
      <span className="grid min-w-0 flex-1">
        <b className="truncate">{name}</b>
        <span className="text-muted text-sm">
          {formatNumber(rows)} {rows === 1 ? 'row' : 'rows'} found
        </span>
      </span>
      <button
        type="button"
        onClick={onClear}
        aria-label="Choose another file"
        className="grid size-9 place-items-center rounded-full text-muted hover:bg-hover hover:text-ink"
      >
        <CloseIcon />
      </button>
    </div>
  );
}

function CheckResult({ check }: { check: ImportCheck }) {
  const skipped = check.problems.length;
  return (
    <>
      <StatStrip
        stats={[
          { label: 'Ready to import', value: formatNumber(check.ready) },
          { label: 'Rows to fix', value: formatNumber(skipped), quiet: !skipped },
          { label: 'In the file', value: formatNumber(check.total) },
        ]}
      />
      <ProblemBox
        title={`${formatNumber(skipped)} ${skipped === 1 ? 'row will be skipped' : 'rows will be skipped'}`}
        rows={check.problems}
      />
    </>
  );
}
