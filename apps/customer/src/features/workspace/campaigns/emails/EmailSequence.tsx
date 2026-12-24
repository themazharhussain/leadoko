'use client';

import { PlusIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import type { QueryKey } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import type { TemplateEmail } from '../../data/types';
import EmailCard from './EmailCard';
import EmailEditor, { type EditingEmail } from './EmailEditor';
import { MAX_VERSIONS } from './versionLetter';

const REMINDER_WAIT_DAYS = 3;
export const blankVersion = (subject = '') => ({ subject, body: '', sent: 0, opened: 0, replied: 0 });

export type EmailSequenceProps = {
  emails: TemplateEmail[];
  intro: ReactNode;
  /** Under the editor's title: the saved email's or the campaign's name. */
  name: string;
  /** Who the emails are for, so "Write it for me" writes for them. */
  who: string;
  /** A campaign to borrow a real person from for "See how it looks". */
  sampleCampaignId?: string;
  /** Up to three versions of each email (saved emails); a campaign's own emails have one. */
  versions?: boolean;
  /** No more reminders past this many emails. */
  maxEmails?: number;
  save: (email: TemplateEmail, index: number) => Promise<void>;
  remove: (email: TemplateEmail, index: number) => Promise<void>;
  invalidates: QueryKey[];
};

/** A first email and its reminders, in sending order, with their versions. Open one to change it. */
export default function EmailSequence({
  emails,
  intro,
  versions = true,
  maxEmails = Number.POSITIVE_INFINITY,
  ...rest
}: EmailSequenceProps) {
  const [shown, setShown] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<EditingEmail | null>(null);

  const addVersion = (email: TemplateEmail, index: number) => {
    const next = [...email.versions, blankVersion(email.versions[0].subject)];
    setShown({ ...shown, [email.id]: next.length - 1 });
    setEditing({ email: { ...email, versions: next }, index, version: next.length - 1, isNew: true, ai: true });
  };

  const addReminder = () =>
    setEditing({
      email: { id: crypto.randomUUID(), waitDays: REMINDER_WAIT_DAYS, versions: [blankVersion()] },
      index: emails.length,
      version: 0,
      isNew: true,
      ai: true,
    });

  return (
    <>
      <p className="text-muted">{intro}</p>
      <ol className="grid">
        {emails.map((email, index) => {
          const version = Math.min(shown[email.id] ?? 0, email.versions.length - 1);
          const written = Boolean(email.versions[version].body);
          return (
            <li key={email.id} className="grid">
              {index > 0 ? (
                <span className="flex items-center gap-2.5 py-3 pl-[22px] text-[15px] text-muted before:h-7 before:w-0.5 before:bg-line before:content-['']">
                  Wait {email.waitDays} {email.waitDays === 1 ? 'day' : 'days'}. If they haven’t replied, send:
                </span>
              ) : null}
              <EmailCard
                email={email}
                index={index}
                version={version}
                onShow={(next) => setShown({ ...shown, [email.id]: next })}
              >
                <Button variant="ghost" size="sm" onClick={() => setEditing({ email, index, version, isNew: false })}>
                  {written ? 'Change this email' : 'Write this email'}
                </Button>
                {versions && email.versions.length < MAX_VERSIONS && written ? (
                  <TextButton onClick={() => addVersion(email, index)}>Try another version</TextButton>
                ) : null}
              </EmailCard>
            </li>
          );
        })}
      </ol>
      {emails.length < maxEmails ? (
        <div>
          <Button variant="ghost" onClick={addReminder}>
            <PlusIcon />
            Add another reminder
          </Button>
        </div>
      ) : null}

      {editing ? (
        <EmailEditor
          {...editing}
          {...rest}
          firstSubject={emails[0]?.versions[0]?.subject ?? ''}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
