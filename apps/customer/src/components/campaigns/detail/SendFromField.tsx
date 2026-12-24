'use client';

import Field from '@leadoko/ui/components/ui/Field';
import Select from '@leadoko/ui/components/ui/Select';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useId } from 'react';
import { useReadyMailboxes } from '@/api/queries';
import MailboxPicker from '@/components/campaigns/MailboxPicker';
import type { CampaignSendFrom } from '@/types/types';

type SendFromFieldProps = {
  sendFrom: CampaignSendFrom;
  mailboxIds: string[];
  onChange: (sendFrom: CampaignSendFrom, mailboxIds: string[]) => void;
};

/** Every ready email account, or a chosen few: the picker only shows for the second. */
export default function SendFromField({ sendFrom, mailboxIds, onChange }: SendFromFieldProps) {
  const id = useId();
  const ready = useReadyMailboxes().data?.counts?.ready ?? 0;

  return (
    <Field htmlFor={id} label="Send from" hint="New email accounts join by themselves once they’re ready.">
      <Select
        id={id}
        value={sendFrom}
        onChange={(event) => onChange(event.target.value as CampaignSendFrom, mailboxIds)}
      >
        <option value="all">All your ready email accounts ({formatNumber(ready)})</option>
        <option value="chosen">Choose email accounts…</option>
      </Select>
      {sendFrom === 'chosen' ? (
        <MailboxPicker value={mailboxIds} onChange={(chosen) => onChange(sendFrom, chosen)} />
      ) : null}
    </Field>
  );
}
