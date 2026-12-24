'use client';

import { formatNumber } from '@leadoko/ui/utils/format';
import { animate } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useSeen } from './useSeen';

/** A number that counts up from 0 the first time it is on screen. Reduced motion shows it straight away. */
export default function CountUp({ value, duration = 1.4 }: { value: number; duration?: number }) {
  const { ref, seen, reduced } = useSeen<HTMLSpanElement>();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(0);

  useEffect(() => {
    if (!seen) return;
    if (reduced) {
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        from.current = latest;
        setShown(Math.round(latest));
      },
    });

    return () => controls.stop();
  }, [seen, reduced, value, duration]);

  return (
    <span ref={ref} className="tabular-nums">
      {formatNumber(shown)}
    </span>
  );
}
