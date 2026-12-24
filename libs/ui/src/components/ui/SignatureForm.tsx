'use client';

import { useId, useState } from 'react';
import Button from './Button';
import HtmlPreview from './HtmlPreview';
import type { EditorInsert } from './RichTextEditor';
import RichTextEditor from './RichTextEditor';
import SegmentedControl from './SegmentedControl';
import TextArea from './TextArea';

/** The same placeholders the server fills in for each email account when it saves. */
export const SIGNATURE_INSERTS: readonly EditorInsert[] = [
  { label: 'First name', text: '{{sender.firstName}}' },
  { label: 'Last name', text: '{{sender.lastName}}' },
  { label: 'Full name', text: '{{sender.fullName}}' },
  { label: 'Email', text: '{{sender.email}}' },
];

type Mode = 'editor' | 'html';
const MODES = [
  { value: 'editor', label: 'Editor' },
  { value: 'html', label: 'HTML' },
] as const;

// Signatures copied from Gmail or Outlook use tables and inline styles the editor would flatten, so they open as HTML.
const isDesigned = (html: string) => /<(table|font)\b|\sstyle="/i.test(html);

type SignatureFormProps = {
  initialHtml: string;
  saveLabel: string;
  busy: boolean;
  onSave: (html: string) => void;
  onCancel: () => void;
};

/** Write a signature in the editor or as HTML, see it as an email would show it, then save. */
export default function SignatureForm({ initialHtml, saveLabel, busy, onSave, onCancel }: SignatureFormProps) {
  const id = useId();
  const [html, setHtml] = useState(initialHtml);
  const [mode, setMode] = useState<Mode>(isDesigned(initialHtml) ? 'html' : 'editor');

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(html);
      }}
    >
      <SegmentedControl label="Write it in" options={MODES} value={mode} onChange={setMode} />
      {mode === 'editor' ? (
        <RichTextEditor label="Signature" value={html} onChange={setHtml} inserts={SIGNATURE_INSERTS} />
      ) : (
        <>
          <label htmlFor={id} className="sr-only">
            Signature HTML
          </label>
          <TextArea
            id={id}
            value={html}
            onChange={(event) => setHtml(event.target.value)}
            spellCheck={false}
            className="min-h-[160px] font-mono text-sm"
          />
          <span className="text-muted text-sm">
            Paste the HTML from your email app. Placeholders like {'{{sender.firstName}}'} work here too.
          </span>
        </>
      )}

      <b className="text-sm">How it will look</b>
      <HtmlPreview title="Signature preview" html={html} />
      <span className="text-muted text-sm">
        Placeholders are filled in with each account’s own name and address when you save. Pictures from other websites
        show in the email, but may not show in this preview.
      </span>

      <div className="flex flex-wrap justify-end gap-2.5">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="dark" size="sm" disabled={busy}>
          {saveLabel}
        </Button>
      </div>
    </form>
  );
}
