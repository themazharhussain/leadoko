import { EXAMPLE_INBOX } from '../constants/content';

/** A static picture of the "Needs you" inbox: only the yeses. */
export default function InboxGlimpse() {
  return (
    <>
      <div
        role="img"
        aria-label="Example Leadoko inbox showing three interested replies"
        className="overflow-hidden rounded-lg border border-line bg-panel shadow-[0_30px_60px_-44px_rgba(14,27,44,0.55)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-line border-b px-5 py-3.5">
          <b className="font-heading font-extrabold text-[15px]">Needs you</b>
          <span className="font-mono text-muted text-xs">3 interested · 214 handled quietly</span>
        </div>

        {EXAMPLE_INBOX.map((message) => (
          <div
            key={message.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-line border-b px-5 py-4 last:border-b-0"
          >
            <span className="font-bold text-[15px]">
              {message.name} <span className="font-normal text-muted">· {message.org}</span>
            </span>
            <time className="font-mono text-muted text-xs">{message.time}</time>
            <p className="col-span-full text-[15px] text-muted">{message.text}</p>
          </div>
        ))}
      </div>
      <span className="font-mono text-[11px] text-muted">Example inbox. Names and clubs are illustrative.</span>
    </>
  );
}
