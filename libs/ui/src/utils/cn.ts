import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Join class names; later Tailwind classes win over earlier ones (so a `className` prop can override a default). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
