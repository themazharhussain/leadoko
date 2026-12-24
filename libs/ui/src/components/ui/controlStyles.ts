import { cn } from '../../utils/cn';

/** Shared by Input and TextArea so every text control has the same edges and focus. */
export function controlClasses(invalid: boolean, className?: string): string {
  return cn(
    'min-h-9 w-full min-w-0 rounded-md border border-line bg-field px-3 py-1.5 text-sm text-ink leading-[1.45] placeholder:text-muted autofill:shadow-[inset_0_0_0_1000px_var(--field)] autofill:[-webkit-text-fill-color:var(--ink)] focus:border-brand focus:outline-none focus:ring-2 focus:ring-focus-soft',
    invalid && 'border-danger focus:border-danger focus:ring-danger/25',
    className
  );
}
