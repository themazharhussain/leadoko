'use client';

import { AnimatePresence, motion } from 'motion/react';

/**
 * The one error above a form's button, in the red notice. Opens and closes smoothly; empty means nothing is shown
 * or announced.
 */
export default function FormError({ message }: { message?: string }) {
  return (
    <AnimatePresence initial={false}>
      {message ? (
        <motion.p
          key="error"
          role="alert"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="overflow-hidden"
        >
          <span className="block rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-[15px] text-danger-ink">
            {message}
          </span>
        </motion.p>
      ) : null}
    </AnimatePresence>
  );
}
