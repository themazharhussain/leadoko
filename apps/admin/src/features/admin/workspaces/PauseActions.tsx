'use client';

import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Field from '@leadoko/ui/components/ui/Field';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useId, useState } from 'react';
import { pauseWorkspace, resumeWorkspace } from '../data/adminApi';
import { adminKeys } from '../data/queryKeys';

// The admin design's pause (leadoko-admin.html, wsActions): a quiet link, then an amber "Pause X?" with the reason
// for the audit log. Paused, the link starts the customer again.

const MIN_REASON = 3;

type PauseActionsProps = { workspaceId: string; workspaceName: string; paused: boolean };

export default function PauseActions({ workspaceId, workspaceName, paused }: PauseActionsProps) {
  const uid = useId();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const invalidates = [adminKeys.workspace(workspaceId), adminKeys.workspaces()];

  const pause = useAction({
    run: () => pauseWorkspace(workspaceId, reason.trim()),
    invalidates,
    success: `${workspaceName} is paused. Nothing is sent until you start them again.`,
    failure: 'Sorry, we couldn’t pause them. Try again.',
    onSuccess: () => {
      setAsking(false);
      setReason('');
    },
  });
  const resume = useAction({
    run: () => resumeWorkspace(workspaceId),
    invalidates,
    success: `${workspaceName} is running again.`,
    failure: 'Sorry, we couldn’t start them again. Try again.',
  });

  if (paused) {
    return (
      <TextButton disabled={resume.isPending} onClick={() => resume.mutate()}>
        Start this customer again
      </TextButton>
    );
  }
  if (!asking) return <TextButton onClick={() => setAsking(true)}>Pause this customer</TextButton>;

  const confirm = () => {
    if (reason.trim().length < MIN_REASON) {
      setError('Write why, for the audit log.');
      return;
    }
    setError(undefined);
    pause.mutate();
  };

  return (
    <ConfirmPanel
      title={`Pause ${workspaceName}?`}
      confirmLabel="Yes, pause it"
      cancelLabel="Cancel"
      busy={pause.isPending}
      onConfirm={confirm}
      onCancel={() => setAsking(false)}
    >
      <span className="grid gap-3">
        <span className="text-[13px] text-muted">
          All sending and warm-up stops for this workspace. The customer sees “Paused by Leadoko. We’ll be in touch.”
        </span>
        <Field htmlFor={`${uid}why`} label="Reason, for the audit log" error={error}>
          <TextArea
            id={`${uid}why`}
            value={reason}
            maxLength={300}
            invalid={Boolean(error)}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </span>
    </ConfirmPanel>
  );
}
