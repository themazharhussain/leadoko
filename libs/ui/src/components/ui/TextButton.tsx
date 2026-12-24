import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

/** Shared look of a quiet underlined action: "Show me more", "Remove", "Upload a list". */
export const TEXT_BUTTON_CLASSES = 'justify-self-start text-muted underline underline-offset-4 hover:text-ink';

/** A button that reads like a link, for the less important action beside a main one. */
export default function TextButton({ className, type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cn(TEXT_BUTTON_CLASSES, className)} {...props} />;
}
