'use client';

import { AnimatePresence, motion } from 'motion/react';

type FieldErrorProps = {
  id: string;
  message?: string;
};

/** Opens and closes smoothly so an error never makes the form jump. */
export default function FieldError({ id, message }: FieldErrorProps) {
  return (
    <AnimatePresence initial={false}>
      {message ? (
        <motion.span
          key="error"
          id={id}
          role="alert"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="block overflow-hidden text-[13px] text-danger-ink"
        >
          {message}
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}
