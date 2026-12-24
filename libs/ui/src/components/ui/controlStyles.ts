import { cn } from '../../utils/cn';

/** Shared by Input and TextArea so every text control has the same edges and focus. */
export function controlClasses(invalid: boolean, className?: string): string {
  return cn(
    'min-h-[50px] w-full min-w-0 rounded-[10px] border-[1.5px] border-line bg-panel px-3.5 py-[11px] text-base text-ink leading-[1.45] placeholder:text-muted autofill:shadow-[inset_0_0_0_1000px_var(--panel)] autofill:[-webkit-text-fill-color:var(--ink)] focus:border-line-focus focus:outline-none',
    invalid && 'border-warn focus:border-warn',
    className
  );
}
