import type { ReactNode } from 'react';
import Button from './Button';

type ConfirmPanelProps = {
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** An amber "are you sure?" that opens in place: what happens, then Yes and No. */
export default function ConfirmPanel({
  title,
  children,
  confirmLabel,
  cancelLabel = 'No, keep it',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmPanelProps) {
  return (
    <div className="grid gap-3 rounded-[10px] bg-warn-soft p-4 text-warn-ink">
      <b>{title}</b>
      {children ? <span>{children}</span> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" loading={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}
