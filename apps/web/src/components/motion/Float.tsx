'use client';

import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

/** Bobs gently up and down, forever. Still with reduced motion. */
export default function Float({
  children,
  distance = 8,
  duration = 6,
  delay = 0,
  className,
}: {
  children: ReactNode;
  distance?: number;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;

  return (
    <motion.div
      animate={{ y: [0, -distance, 0] }}
      transition={{ duration, delay, ease: 'easeInOut', repeat: Number.POSITIVE_INFINITY }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
