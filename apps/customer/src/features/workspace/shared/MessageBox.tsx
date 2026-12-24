import { cn } from '@leadoko/ui/utils/cn';
import type { ReactNode } from 'react';

/** An email's words, line breaks kept, always white like a real inbox. `quiet` for what we sent. */
export default function MessageBox({ quiet = false, children }: { quiet?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'whitespace-pre-wrap rounded-[10px] border border-line bg-mail px-[18px] py-4 font-mail text-sm leading-relaxed',
        quiet ? 'text-mail-muted' : 'text-mail-ink'
      )}
    >
      {children}
    </div>
  );
}
