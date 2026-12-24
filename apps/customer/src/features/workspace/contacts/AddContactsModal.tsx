'use client';

import { CloseIcon, KiteIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import Chip from '@leadoko/ui/components/ui/Chip';
import Field from '@leadoko/ui/components/ui/Field';
import FileDrop from '@leadoko/ui/components/ui/FileDrop';
import Input from '@leadoko/ui/components/ui/Input';
import Modal from '@leadoko/ui/components/ui/Modal';
import Select from '@leadoko/ui/components/ui/Select';
import StatStrip from '@leadoko/ui/components/ui/StatStrip';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatNumber } from '@leadoko/ui/utils/format';
import { saveFile } from '@leadoko/ui/utils/saveFile';
import { useId, useState } from 'react';
import { importContacts } from '../data/contactsApi';
import { workspaceKeys } from '../data/queryKeys';
import type { ContactImportResult } from '../data/types';
import PickRow from '../shared/PickRow';
import { useCampaignChoices } from '../shared/queries';
import {
  businessesIn,
  checkDroppedFile,
  DO_NOT_CONTACT_SAMPLE_CSV,
  hasEmailHeader,
  resultWords,
  SAMPLE_CSV,
  splitLines,
} from './contactFiles';

type Kind = 'email' | 'do-not-contact';
const LIST_NAMES = ['Existing customers', 'Current prospects', 'Old customers'] as const;
type DroppedFile = { name: string; text: string; people: number };

type AddContactsModalProps = { start?: Kind; onClose: () => void };

/** One question first: people to email go into a campaign; people you already work with are never emailed. */
export default function AddContactsModal({ start, onClose }: AddContactsModalProps) {
  const id = useId();
  const [kind, setKind] = useState<Kind | null>(start ?? null);
  const [listName, setListName] = useState<string>(LIST_NAMES[0]);
  const [campaignId, setCampaignId] = useState('');
  const [text, setText] = useState('');
  // A spreadsheet dropped to add people to a campaign goes in whole, so their names, titles and companies come too.
  const [file, setFile] = useState<DroppedFile | null>(null);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<ContactImportResult | null>(null);
  // Do not contact asks first: the businesses an upload would block, before anything is saved.
  const [blocking, setBlocking] = useState<string[] | null>(null);
  const campaigns = useCampaignChoices();
  const chosenCampaign = campaignId || campaigns[0]?.id || '';

  const run = useAction({
    run: () =>
      importContacts(
        kind === 'do-not-contact'
          ? {
              kind: 'do-not-contact',
              listName: listName.trim() || 'Uploaded list',
              lines: splitLines(file ? file.text : text),
            }
          : file && hasEmailHeader(file.text)
            ? { kind: 'email-csv', campaignId: chosenCampaign, csv: file.text }
            : { kind: 'email', campaignId: chosenCampaign, lines: splitLines(file ? file.text : text) }
      ),
    invalidates: [workspaceKeys.contacts(), workspaceKeys.doNotContact()],
    failure: 'Couldn’t read the list.',
    onSuccess: setResult,
  });

  const next = () => {
    if (!file && !splitLines(text).length) {
      return setError(
        kind === 'do-not-contact'
          ? 'Paste some email addresses or websites first, or drop a spreadsheet.'
          : 'Paste some email addresses first, or drop a spreadsheet.'
      );
    }
    if (kind !== 'do-not-contact') return run.mutate();
    const businesses = businessesIn(splitLines(file ? file.text : text));
    if (!businesses.length) return setError('We couldn’t find any email addresses or websites to block.');
    setBlocking(businesses);
  };

  const title = !kind ? 'Add contacts' : kind === 'do-not-contact' ? 'Do not contact' : 'People to email';
  const back = kind && !start && !result ? () => setKind(null) : undefined;

  if (!kind) {
    return (
      <Modal title={title} onClose={onClose}>
        <p className="text-[15px] text-muted">Who are these people?</p>
        <div className="grid gap-3">
          <PickRow
            mark={<KiteIcon className="size-5" />}
            title="People I want to email"
            detail="We add them to a campaign and email them for you."
            onClick={() => setKind('email')}
          />
          <PickRow
            mark={<CloseIcon className="size-5" />}
            title="People I already work with"
            detail="Customers, people you’re already talking to, old customers. We’ll never email them."
            onClick={() => setKind('do-not-contact')}
          />
        </div>
      </Modal>
    );
  }

  if (blocking && !result) {
    return (
      <Modal
        title={title}
        onBack={() => setBlocking(null)}
        onClose={onClose}
        locked={run.isPending}
        footer={
          <Button loading={run.isPending} onClick={() => run.mutate()}>
            {`Yes, block ${formatNumber(blocking.length)} ${blocking.length === 1 ? 'business' : 'businesses'}`}
          </Button>
        }
      >
        <p className="text-[15px]">
          This blocks <b>{formatNumber(blocking.length)}</b> {blocking.length === 1 ? 'business' : 'businesses'}. Nobody
          at them will be emailed from any campaign.
        </p>
        <TagLine values={blocking} />
        <p className="text-muted text-sm">
          If this is a list of people you want to email, go back and choose “People I want to email” instead.
        </p>
      </Modal>
    );
  }

  if (result) {
    const campaignName = campaigns.find((c) => c.id === chosenCampaign)?.name ?? '';
    return (
      <Modal
        title={title}
        onClose={onClose}
        footer={
          <>
            {result.listId ? (
              <ButtonLink href={ROUTES.doNotContactList(result.listId)} variant="ghost" onClick={onClose}>
                Open the list
              </ButtonLink>
            ) : null}
            <Button onClick={onClose}>Done</Button>
          </>
        }
      >
        <StatStrip
          stats={[
            {
              label: kind === 'do-not-contact' ? 'Businesses added' : 'People added',
              value: formatNumber(result.added),
            },
            { label: 'Already on a list', value: formatNumber(result.alreadyThere) },
            ...(kind === 'do-not-contact' ? [] : [{ label: 'On do not contact', value: formatNumber(result.skipped) }]),
            ...(result.invalid ? [{ label: 'Not used', value: formatNumber(result.invalid) }] : []),
          ]}
        />
        <p className="text-center text-muted text-sm">{resultWords(kind, result, listName, campaignName)}</p>
      </Modal>
    );
  }

  return (
    <Modal
      title={title}
      onBack={back}
      onClose={onClose}
      footer={
        <Button loading={run.isPending} onClick={next}>
          Next
        </Button>
      }
    >
      {kind === 'do-not-contact' ? (
        <>
          <Field htmlFor={`${id}name`} label="What’s on this list?">
            <Input id={`${id}name`} value={listName} onChange={(event) => setListName(event.target.value)} />
            <div className="flex flex-wrap gap-2.5">
              {LIST_NAMES.map((name) => (
                <Chip key={name} pressed={listName === name} onClick={() => setListName(name)}>
                  {name}
                </Chip>
              ))}
            </div>
          </Field>
          <p className="text-[15px] text-muted">
            We take the website from each email address, so nobody at those businesses is emailed. A list of websites
            works too.
          </p>
        </>
      ) : (
        <Field htmlFor={`${id}camp`} label="Which campaign?">
          <Select id={`${id}camp`} value={chosenCampaign} onChange={(event) => setCampaignId(event.target.value)}>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <FileDrop
        accept=".csv,.txt"
        title={file ? file.name : 'Drop a spreadsheet here'}
        onText={(dropped, name) => {
          const checked = checkDroppedFile(kind === 'do-not-contact' ? kind : 'email', dropped);
          setError(checked.error);
          setFile(checked.error === undefined ? { name, text: dropped, people: checked.found } : null);
        }}
      >
        {file
          ? kind === 'do-not-contact'
            ? `${formatNumber(file.people)} ${file.people === 1 ? 'business' : 'businesses'}. Click to choose another file.`
            : `${formatNumber(file.people)} ${file.people === 1 ? 'person' : 'people'}. Click to choose another file.`
          : kind === 'do-not-contact'
            ? 'or click to choose one. Save it as CSV first. We read every email address and website in it.'
            : 'or click to choose one. Save it as CSV first. We need an Email column; First name, Last name, Job title, Company and Website are used too.'}
      </FileDrop>
      <span className="-mt-3 flex flex-wrap gap-4 text-[15px]">
        <TextButton
          onClick={() =>
            kind === 'do-not-contact'
              ? saveFile(DO_NOT_CONTACT_SAMPLE_CSV, 'leadoko-do-not-contact-sample.csv')
              : saveFile(SAMPLE_CSV, 'leadoko-sample.csv')
          }
        >
          Download a sample
        </TextButton>
        {file ? <TextButton onClick={() => setFile(null)}>Remove file</TextButton> : null}
      </span>
      <Field
        htmlFor={`${id}text`}
        label={kind === 'do-not-contact' ? 'Or paste them, one per line' : 'Or paste email addresses, one per line'}
        error={error}
      >
        <TextArea
          id={`${id}text`}
          value={text}
          invalid={Boolean(error)}
          // A chosen file is what gets added; the box waits until it is removed.
          disabled={Boolean(file)}
          onChange={(event) => {
            setText(event.target.value);
            setError(undefined);
          }}
          placeholder={
            kind === 'do-not-contact'
              ? 'smartertechnologies.com\njane@harbourside-fc.co.uk'
              : 'jane@company.com\ntom@business.co.uk'
          }
          className="min-h-[120px]"
        />
      </Field>
    </Modal>
  );
}

/** The first few businesses an upload blocks, and how many more. */
function TagLine({ values }: { values: string[] }) {
  const shown = values.slice(0, 5);
  const more = values.length - shown.length;
  return (
    <p className="rounded-[10px] border border-line px-4 py-3 text-[15px] [overflow-wrap:anywhere]">
      {shown.join(', ')}
      {more > 0 ? <span className="text-muted">{` and ${formatNumber(more)} more`}</span> : null}
    </p>
  );
}
