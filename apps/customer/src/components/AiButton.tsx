import { SparkIcon } from '@leadoko/ui/components/icons';

type AiButtonProps = {
  onClick: () => void;
  busy: boolean;
  label: string;
};

/** "Write it for me" / "Suggest a subject": a small pill with the red sparkle. */
export default function AiButton({ onClick, busy, label }: AiButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border-[1.5px] border-line bg-panel px-3 font-bold text-ink text-sm leading-none hover:bg-hover disabled:cursor-default disabled:opacity-60"
    >
      <SparkIcon />
      {busy ? 'Writing…' : label}
    </button>
  );
}
