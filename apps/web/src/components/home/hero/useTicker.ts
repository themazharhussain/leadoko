'use client';

import { useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';

/** Counts `start`, `start + 1`, … up to `max`, then starts over. Stays on `still` with reduced motion. */
export function useTicker({ start, max, every, still }: { start: number; max: number; every: number; still: number }) {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(start);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => setValue((current) => (current >= max ? start : current + 1)), every);

    return () => window.clearInterval(timer);
  }, [reduced, start, max, every]);

  return reduced ? still : value;
}
