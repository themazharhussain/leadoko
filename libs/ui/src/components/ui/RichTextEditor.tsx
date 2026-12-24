'use client';

import Image from '@tiptap/extension-image';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useState } from 'react';
import { cn } from '../../utils/cn';
import AddressRow from './AddressRow';

export type EditorInsert = { label: string; text: string };

type RichTextEditorProps = {
  /** HTML in, HTML out. The server cleans whatever is saved. */
  value: string;
  onChange: (html: string) => void;
  /** Names the editing area for screen readers. */
  label: string;
  /** Text the person can drop in at the cursor, e.g. placeholders. */
  inserts?: readonly EditorInsert[];
};

type Asking = 'link' | 'picture' | null;

const TOOL =
  'min-h-[34px] min-w-[34px] rounded-lg px-2 text-sm text-ink hover:bg-hover aria-pressed:bg-ink aria-pressed:text-canvas';

/** A small editor for short formatted text such as a signature: bold, italic, underline, links, pictures. */
export default function RichTextEditor({ value, onChange, label, inserts = [] }: RichTextEditorProps) {
  const [asking, setAsking] = useState<Asking>(null);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        code: false,
        blockquote: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, protocols: ['mailto', 'tel'] },
      }),
      Image.configure({ inline: true, allowBase64: false }),
    ],
    content: value,
    // Rendered in the browser only, so the server and the first paint never disagree.
    immediatelyRender: false,
    editorProps: { attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true' } },
    onUpdate: ({ editor: changed }) => onChange(changed.getHTML()),
  });
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      underline: e?.isActive('underline') ?? false,
      link: e?.isActive('link') ?? false,
    }),
  });

  // A new value from outside (switching back from HTML, a fresh import) replaces what is shown.
  useEffect(() => {
    if (editor && value !== editor.getHTML()) editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  const chain = () => editor?.chain().focus();

  return (
    <div className="grid overflow-hidden rounded-[10px] border-[1.5px] border-line bg-panel focus-within:border-line-focus">
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex flex-wrap items-center gap-1 border-line border-b p-1.5"
      >
        <button
          type="button"
          className={cn(TOOL, 'font-bold')}
          aria-pressed={active?.bold}
          onClick={() => chain()?.toggleBold().run()}
        >
          B
        </button>
        <button
          type="button"
          className={cn(TOOL, 'italic')}
          aria-pressed={active?.italic}
          onClick={() => chain()?.toggleItalic().run()}
        >
          I
        </button>
        <button
          type="button"
          className={cn(TOOL, 'underline')}
          aria-pressed={active?.underline}
          onClick={() => chain()?.toggleUnderline().run()}
        >
          U
        </button>
        <button
          type="button"
          className={TOOL}
          aria-pressed={active?.link}
          onClick={() => (active?.link ? chain()?.unsetLink().run() : setAsking(asking === 'link' ? null : 'link'))}
        >
          {active?.link ? 'Remove link' : 'Link'}
        </button>
        <button
          type="button"
          className={TOOL}
          aria-pressed={asking === 'picture'}
          onClick={() => setAsking(asking === 'picture' ? null : 'picture')}
        >
          Picture
        </button>
        {inserts.length ? <span className="mx-1 h-5 w-px bg-line" aria-hidden /> : null}
        {inserts.map((insert) => (
          <button
            key={insert.text}
            type="button"
            className={cn(TOOL, 'text-muted')}
            onClick={() => chain()?.insertContent(insert.text).run()}
          >
            + {insert.label}
          </button>
        ))}
      </div>

      {asking ? (
        <AddressRow
          kind={asking}
          onCancel={() => setAsking(null)}
          onAdd={(address) => {
            if (asking === 'link') chain()?.extendMarkRange('link').setLink({ href: address }).run();
            else chain()?.setImage({ src: address }).run();
            setAsking(null);
          }}
        />
      ) : null}

      <EditorContent
        editor={editor}
        className="min-h-[140px] px-3.5 py-3 leading-[1.55] [&_.ProseMirror]:min-h-[116px] [&_.ProseMirror]:outline-none [&_a]:text-focus [&_a]:underline [&_img]:inline-block [&_img]:max-h-24 [&_p]:my-0"
      />
    </div>
  );
}
