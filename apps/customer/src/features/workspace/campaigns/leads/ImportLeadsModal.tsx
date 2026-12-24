'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import FileDrop from '@leadoko/ui/components/ui/FileDrop';
import Modal from '@leadoko/ui/components/ui/Modal';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useId, useState } from 'react';
import { importLeads } from '../../data/campaignsApi';
import { workspaceKeys } from '../../data/queryKeys';
import type { LeadImportResult } from '../../data/types';

type ImportLeadsModalProps = { campaignId: string; onClose: () => void };

/** Drop a spreadsheet (CSV) or paste it: a header row names the columns (email, first name, company, website). */
export default function ImportLeadsModal({ campaignId, onClose }: ImportLeadsModalProps) {
  const id = useId();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string>();
  const [result, setResult] = useState<LeadImportResult | null>(null);

  const run = useAction({
    run: () => importLeads(campaignId, csv),
    invalidates: [workspaceKeys.campaigns(), workspaceKeys.campaignPeople(campaignId)],
    failure: 'Couldn’t read the file.',
    onSuccess: setResult,
  });

  if (result) {
    return (
      <Modal title="People added" onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
        <StatStrip
          stats={[
            { label: 'Added', value: formatNumber(result.added) },
            { label: 'Already in it', value: formatNumber(result.duplicate) },
            { label: 'On do not contact', value: formatNumber(result.suppressed) },
            { label: 'Couldn’t read', value: formatNumber(result.invalid + result.locked) },
          ]}
        />
        <p className="text-center text-muted text-sm">
          They get the first email from the next working morning, once an email account is ready.
          {result.locked
            ? ` ${formatNumber(result.locked)} ${result.locked === 1 ? 'person was' : 'people were'} emailed recently by another Leadoko customer, so we left them out.`
            : ''}
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Add people from a spreadsheet"
      onClose={onClose}
      footer={
        <Button loading={run.isPending} disabled={!csv.trim()} onClick={() => run.mutate()}>
          Add them
        </Button>
      }
    >
      <FileDrop
        accept=".csv,.txt"
        title={fileName ? `Using ${fileName}` : 'Drop a CSV here, or click to choose one'}
        onText={(text, name) => {
          setCsv(text);
          setFileName(name);
        }}
      >
        The first row names the columns: email, first name, last name, title, company, website.
      </FileDrop>
      <Field htmlFor={`${id}csv`} label="Or paste it">
        <TextArea
          id={`${id}csv`}
          rows={6}
          value={csv}
          placeholder={'email,first name,company,website\njane@acme.com,Jane,Acme,acme.com'}
          onChange={(event) => {
            setCsv(event.target.value);
            setFileName(undefined);
          }}
        />
      </Field>
    </Modal>
  );
}
