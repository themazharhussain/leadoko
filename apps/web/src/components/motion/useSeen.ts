'use client';

import { useInView, useReducedMotion } from 'motion/react';
import { useRef } from 'react';

/**
 * `ref` for an element and `seen`: true once it has scrolled into view (and stays true). With reduced motion it is
 * true from the start, so content shows at once and nothing moves.
 */
export function useSeen<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const reduced = useReducedMotion();
  const inView = useInView(ref, { once: true, margin: '0px 0px -12% 0px' });

  return { ref, seen: Boolean(reduced) || inView, reduced: Boolean(reduced) };
}
