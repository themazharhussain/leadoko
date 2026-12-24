'use client';

import { type HTMLMotionProps, motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

const EASE = [0.21, 0.8, 0.3, 1] as const;
const VIEWPORT = { once: true, margin: '0px 0px -10% 0px' } as const;

const ITEM = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.65, ease: EASE } },
};

type RevealProps = Omit<HTMLMotionProps<'div'>, 'children'> & { children: ReactNode };

/** Fades and rises into place the first time it scrolls into view. Plain markup with reduced motion. */
export function Reveal({ children, delay = 0, ...props }: RevealProps & { delay?: number }) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={props.className}>{children}</div>;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT}
      transition={{ duration: 0.65, delay, ease: EASE }}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/** A group whose `RevealItem` children come in one after another. `onMount` plays at once instead of on scroll. */
export function RevealGroup({
  children,
  stagger = 0.1,
  delay = 0,
  onMount = false,
  ...props
}: RevealProps & { stagger?: number; delay?: number; onMount?: boolean }) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={props.className}>{children}</div>;

  const variants = { hidden: {}, show: { transition: { staggerChildren: stagger, delayChildren: delay } } };
  const play = onMount ? { animate: 'show' } : { whileInView: 'show', viewport: VIEWPORT };

  return (
    <motion.div initial="hidden" variants={variants} {...play} {...props}>
      {children}
    </motion.div>
  );
}

export function RevealItem({ children, ...props }: RevealProps) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={props.className}>{children}</div>;

  return (
    <motion.div variants={ITEM} {...props}>
      {children}
    </motion.div>
  );
}
