import { cn } from '../../utils/cn';

/** Shared by Input and TextArea so every text control has the same edges and focus. */
export function controlClasses(invalid: boolean, className?: string): string {
  return cn(
    'min-h-11 w-full min-w-0 rounded-lg border border-line bg-panel px-3.5 py-2.5 text-[15px] shadow-card text-ink leading-[1.45] placeholder:text-muted autofill:shadow-[inset_0_0_0_1000px_var(--panel)] autofill:[-webkit-text-fill-color:var(--ink)] focus:border-brand focus:outline-none focus:ring-3 focus:ring-focus-soft',
    invalid && 'border-warn focus:border-warn',
    className
  );
}
