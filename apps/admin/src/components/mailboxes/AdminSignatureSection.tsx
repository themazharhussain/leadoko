'use client';

import Button from '@leadoko/ui/components/ui/Button';
import HtmlPreview from '@leadoko/ui/components/ui/HtmlPreview';
import Loading from '@leadoko/ui/components/ui/Loading';
import { LoadError } from '@leadoko/ui/components/ui/QueryState';
import SignatureForm from '@leadoko/ui/components/ui/SignatureForm';
import Switch from '@leadoko/ui/components/ui/Switch';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatShortDate } from '@leadoko/ui/utils/format';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getMailboxSignature, importMailboxSignature, saveMailboxSignature } from '@/api/adminApi';
import { adminKeys } from '@/api/queryKeys';
import type { AdminSignature } from '@/types/types';

const whereFrom = (signature: AdminSignature) => {
  if (signature.source === 'default') return 'The customer’s starting signature. You can change it or bring theirs in.';
  if (signature.source === 'provider' && signature.importedAt) {
    return `Brought in from Gmail on ${formatShortDate(signature.importedAt)}.`;
  }
  return 'Written in Leadoko.';
};

/** The signature under one customer inbox's campaign emails: see it, change it, bring it in from Gmail, or turn it off. */
export default function AdminSignatureSection({ mailboxId, hasName }: { mailboxId: string; hasName: boolean }) {
  const [editing, setEditing] = useState(false);
  const key = adminKeys.mailboxSignature(mailboxId);
  const query = useQuery({ queryKey: key, queryFn: () => getMailboxSignature(mailboxId) });
  const signature = query.data;

  const save = useAction({
    run: (input: { html: string; append: boolean }) => saveMailboxSignature(mailboxId, input),
    invalidates: [key],
    success: 'Signature saved.',
    failure: 'Couldn’t save the signature.',
    onSuccess: () => setEditing(false),
  });
  const bringIn = useAction({
    run: () => importMailboxSignature(mailboxId),
    invalidates: [key],
    success: (reply) =>
      reply.result === 'imported'
        ? 'Brought in the Gmail signature.'
        : 'Gmail has no signature for this account, so we kept this one.',
    failure: 'Couldn’t bring in the Gmail signature.',
  });

  if (query.error) return <LoadError title="We couldn’t load the signature" error={query.error} />;
  if (!signature) return <Loading />;

  return (
    <section aria-labelledby={`${mailboxId}-signature`} className="grid gap-3 rounded-xl border border-line p-4">
      <h3 id={`${mailboxId}-signature`} className="font-bold">
        Signature
      </h3>
      {editing ? (
        <SignatureForm
          initialHtml={signature.html}
          saveLabel="Save signature"
          busy={save.isPending}
          onSave={(html) => save.mutate({ html, append: signature.append })}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <HtmlPreview title="Signature" html={signature.html} />
          <span className="text-muted text-sm">{whereFrom(signature)}</span>
          {!hasName && signature.source === 'default' ? (
            <span className="text-sm text-warn-ink">
              This account has no name, so emails sign without one. Write a signature.
            </span>
          ) : null}
          <div className="flex flex-wrap gap-2.5">
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              Change signature
            </Button>
            {signature.canImport ? (
              <Button variant="ghost" size="sm" disabled={bringIn.isPending} onClick={() => bringIn.mutate()}>
                Bring in from Gmail
              </Button>
            ) : null}
          </div>
        </>
      )}
      <Switch
        title="Add it to campaign emails"
        note={
          signature.append
            ? 'On. It goes under every campaign email from this account.'
            : 'Off. Use this if the templates already end with a signature.'
        }
        checked={signature.append}
        disabled={save.isPending}
        onChange={(append) => save.mutate({ html: signature.html, append })}
      />
    </section>
  );
}
