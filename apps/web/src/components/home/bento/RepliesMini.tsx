import Avatar from '@leadoko/ui/components/ui/Avatar';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import { EXAMPLE_REPLIES } from '@/constants/content';

/** The replies inbox: only the interested replies, newest first. */
export default function RepliesMini() {
  return (
    <RevealGroup stagger={0.15} className="grid gap-2">
      {EXAMPLE_REPLIES.slice(0, 3).map((reply) => (
        <RevealItem
          key={reply.name}
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-line bg-canvas px-3 py-2"
        >
          <Avatar name={reply.name} tone="hot" />
          <div className="min-w-0">
            <div className="truncate font-medium text-[13px]">
              {reply.name} <span className="font-normal text-muted">· {reply.org}</span>
            </div>
            <div className="truncate text-muted text-xs">{reply.text}</div>
          </div>
          <div className="grid justify-items-end gap-1">
            <StatusTag tone="hot">Interested</StatusTag>
            <time className="font-mono text-[11px] text-muted">{reply.time}</time>
          </div>
        </RevealItem>
      ))}
    </RevealGroup>
  );
}
