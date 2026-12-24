import Meter from '@leadoko/ui/components/ui/Meter';
import { formatNumber } from '@leadoko/ui/utils/format';

type UsageBarProps = { value: number; max: number; attention?: boolean };

/** A short bar and "used/limit" side by side, for a table cell. */
export default function UsageBar({ value, max, attention = false }: UsageBarProps) {
  return (
    <span className="inline-grid grid-cols-[64px_auto] items-center gap-2">
      <Meter
        value={max ? value / max : 0}
        label={`${formatNumber(value)} of ${formatNumber(max)}`}
        attention={attention}
      />
      <span className="tabular-nums">
        {formatNumber(value)}/{formatNumber(max)}
      </span>
    </span>
  );
}
