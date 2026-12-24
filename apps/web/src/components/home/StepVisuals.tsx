import { MailIcon, SearchIcon, TickIcon } from '@leadoko/ui/components/icons';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import { PROVIDERS } from '@/constants/content';

const ROW = 'flex items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2 text-[13px]';

/** Step 1: three ways to connect an inbox. */
export function ConnectVisual() {
  return (
    <RevealGroup stagger={0.12} className="grid gap-2">
      {PROVIDERS.slice(0, 3).map((name) => (
        <RevealItem key={name} className={ROW}>
          <MailIcon className="size-4 text-brand" />
          <span className="flex-1 font-medium">{name}</span>
          <span className="inline-flex items-center gap-1 text-ok-ink text-xs">
            <TickIcon className="size-3.5 stroke-[2.4]" /> Connected
          </span>
        </RevealItem>
      ))}
    </RevealGroup>
  );
}

/** Step 2: a sentence, and what was found from it. */
export function DescribeVisual() {
  return (
    <RevealGroup stagger={0.14} className="grid gap-2">
      <RevealItem className={`${ROW} text-ink`}>
        <SearchIcon className="size-4 text-brand" />
        Heads of HR at law firms in Chicago
      </RevealItem>
      <RevealItem className={ROW}>
        <span className="font-mono font-semibold">48</span>
        <span className="text-muted">companies found</span>
      </RevealItem>
      <RevealItem className={ROW}>
        <span className="font-mono font-semibold">61</span>
        <span className="text-muted">people, emails verified</span>
      </RevealItem>
    </RevealGroup>
  );
}

/** Step 3: the email, its follow-up, and the reply. */
export function RepliesVisual() {
  return (
    <RevealGroup stagger={0.14} className="grid gap-2">
      <RevealItem className={ROW}>
        <span className="font-mono text-muted text-xs">Day 1</span>
        <span className="flex-1">First email sent</span>
      </RevealItem>
      <RevealItem className={ROW}>
        <span className="font-mono text-muted text-xs">Day 3</span>
        <span className="flex-1">Follow-up sent</span>
      </RevealItem>
      <RevealItem className={`${ROW} border-brand/30 bg-brand-soft`}>
        <span className="flex-1 font-medium text-brand-strong">Reply: interested</span>
        <span className="rounded-full bg-brand px-2 py-0.5 font-semibold text-[11px] text-white">New</span>
      </RevealItem>
    </RevealGroup>
  );
}
