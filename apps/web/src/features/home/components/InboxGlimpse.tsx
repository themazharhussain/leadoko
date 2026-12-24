import { EXAMPLE_INBOX } from '../constants/content';
import { PictureWindow } from './StepCard';

/** A picture of the "Needs you" inbox: only the yeses. */
export default function InboxGlimpse() {
  return (
    <PictureWindow title="Needs you" aside="3 interested, 214 handled quietly">
      <ul>
        {EXAMPLE_INBOX.map((message) => (
          <li
            key={message.name}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-line border-b px-5 py-4 last:border-b-0"
          >
            <span className="font-bold">
              {message.name} <span className="font-normal text-muted">{message.org}</span>
            </span>
            <time className="text-[13px] text-muted">{message.time}</time>
            <p className="col-span-full text-muted leading-normal">{message.text}</p>
          </li>
        ))}
      </ul>
      <p className="border-line border-t px-5 py-2.5 text-[13px] text-muted">
        Example inbox. Names and clubs are illustrative.
      </p>
    </PictureWindow>
  );
}
