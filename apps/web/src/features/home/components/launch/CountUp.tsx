'use client';

import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 700;

/** Shows `value`; when `animate` is on and the value rises, it counts up with an ease-out. */
export default function CountUp({ value, animate }: { value: number; animate: boolean }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    if (!animate || value <= from.current) {
      from.current = value;
      setShown(value);
      return;
    }

    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / DURATION_MS);
      setShown(Math.round(origin + (value - origin) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [value, animate]);

  return <>{shown}</>;
}
