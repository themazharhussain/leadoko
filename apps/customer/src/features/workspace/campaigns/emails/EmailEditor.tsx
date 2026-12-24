'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Drawer from '@leadoko/ui/components/ui/Drawer';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Select from '@leadoko/ui/components/ui/Select';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import type { QueryKey } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import type { TemplateEmail } from '../../data/types';
import { EMAIL_TAGS, insertAtCursor } from '../../shared/emailTags';
import { useEmailWriter } from '../../shared/useEmailWriter';
import EmailPreview from './EmailPreview';
import { versionLetter } from './versionLetter';
import WriteItBox from './WriteItBox';

const WAIT_CHOICES = [1, 2, 3, 4, 5, 7, 10] as const;

export type EditingEmail = {
  email: TemplateEmail;
  /** 0 for the first email; reminders have no subject of their own. */
  index: number;
  version: number;
  /** A reminder or version that has never been saved. */
  isNew: boolean;
  /** Open with the "Write it for me" box showing. */
  ai?: boolean;
};

type EmailEditorProps = EditingEmail & {
  name: string;
  who: string;
  firstSubject: string;
  sampleCampaignId?: string;
  save: (email: TemplateEmail, index: number) => Promise<void>;
  remove: (email: TemplateEmail, index: number) => Promise<void>;
  invalidates: QueryKey[];
  onClose: () => void;
};

/** Write or change one version of one email. Reminders go as replies to the first, so they only have a wait and a message. */
export default function EmailEditor(props: EmailEditorProps) {
  const { email, index, version, isNew, name, who, firstSubject, sampleCampaignId, invalidates, onClose } = props;
  const id = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [waitDays, setWaitDays] = useState(email.waitDays);
  const [draft, setDraft] = useState(email.versions[version]);
  const [preview, setPreview] = useState(false);
  const [ai, setAi] = useState(props.ai ?? false);
  const several = email.versions.length > 1;
  const isReminder = index > 0;

  const writer = useEmailWriter(who, (suggestion) =>
    setDraft((current) => ({
      ...current,
      body: suggestion.body,
      subject: !isReminder && !current.subject ? suggestion.subject : current.subject,
    }))
  );

  const save = useAction({
    run: (versions: TemplateEmail['versions']) => props.save({ ...email, waitDays, versions }, index),
    invalidates,
    success: (_, versions) =>
      versions.length < email.versions.length ? 'Version removed.' : 'Saved. New emails will use this.',
    failure: 'Couldn’t save the email.',
    onSuccess: onClose,
  });

  const removeReminder = useAction({
    run: () => props.remove(email, index),
    invalidates,
    success: 'Reminder removed.',
    failure: 'Couldn’t remove the reminder.',
    onSuccess: onClose,
  });

  const insertTag = (tag: string) => {
    const box = bodyRef.current;
    const start = box?.selectionStart ?? draft.body.length;
    const next = insertAtCursor(draft.body, tag, start, box?.selectionEnd ?? start);
    setDraft({ ...draft, body: next.text });
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const busy = save.isPending || removeReminder.isPending;
  const remove =
    version > 0 && !isNew ? (
      <TextButton
        className="ml-auto"
        disabled={busy}
        onClick={() => save.mutate(email.versions.filter((_, at) => at !== version))}
      >
        Remove version {versionLetter(version)}
      </TextButton>
    ) : isReminder && version === 0 && !isNew ? (
      <TextButton className="ml-auto" disabled={busy} onClick={() => removeReminder.mutate()}>
        Remove this reminder
      </TextButton>
    ) : null;

  return (
    <Drawer
      wide
      title={`Email ${index + 1}${several ? `, version ${versionLetter(version)}` : ''}`}
      subtitle={name}
      onClose={onClose}
      footer={
        <>
          <Button
            loading={save.isPending}
            onClick={() => save.mutate(email.versions.map((entry, at) => (at === version ? draft : entry)))}
          >
            Save
          </Button>
          <Button variant="ghost" onClick={() => setPreview(!preview)}>
            {preview ? 'Back to editing' : 'See how it looks'}
          </Button>
          {remove}
        </>
      }
    >
      {preview ? (
        <EmailPreview
          version={draft}
          firstSubject={firstSubject}
          isReminder={isReminder}
          sampleCampaignId={sampleCampaignId}
        />
      ) : (
        <>
          {!isReminder ? (
            <Field htmlFor={`${id}subject`} label="Subject">
              <Input
                id={`${id}subject`}
                value={draft.subject}
                placeholder="A quick idea for {{company}}"
                onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
              />
            </Field>
          ) : version === 0 ? (
            <Field
              htmlFor={`${id}wait`}
              label="Send it after"
              hint="It goes as a reply to your first email, so it keeps the same subject."
            >
              <Select id={`${id}wait`} value={waitDays} onChange={(event) => setWaitDays(Number(event.target.value))}>
                {WAIT_CHOICES.map((days) => (
                  <option key={days} value={days}>
                    {days} {days === 1 ? 'day' : 'days'}, if they haven’t replied
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            htmlFor={`${id}body`}
            label="Message"
            hint="These fill in for each person, so {{firstName}} becomes Hannah, Dev or Sam."
          >
            <TextArea
              ref={bodyRef}
              id={`${id}body`}
              value={draft.body}
              placeholder="Hi {{firstName}}, …"
              className="min-h-[230px]"
              onChange={(event) => setDraft({ ...draft, body: event.target.value })}
            />
            <div className="flex flex-wrap gap-2">
              {EMAIL_TAGS.map(({ tag, label }) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => insertTag(tag)}
                  className="min-h-8 rounded-lg border-[1.5px] border-line border-dashed bg-panel px-3 font-medium text-ink text-sm leading-none hover:border-muted hover:border-solid"
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
          {ai ? (
            <WriteItBox
              isReminder={isReminder}
              busy={writer.busy}
              onWrite={async (ask) => {
                if (await writer.write(ask)) setAi(false);
              }}
              onCancel={() => setAi(false)}
            />
          ) : (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setAi(true)}>
                Write it for me
              </Button>
            </div>
          )}
          <p className="text-muted text-sm">Your signature is added at the bottom for you.</p>
        </>
      )}
    </Drawer>
  );
}
