import Avatar from '@leadoko/ui/components/ui/Avatar';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { PREVIEW_PEOPLE } from '../constants/content';
import { PictureWindow } from './StepCard';

/** A picture of the people a search finds, each with a checked address. */
export default function PeopleGlimpse() {
  return (
    <PictureWindow title="People found" aside="Example">
      <ul>
        {PREVIEW_PEOPLE.slice(0, 4).map((person) => (
          <li key={person.name} className="flex items-center gap-3 border-line border-b px-5 py-2.5 last:border-b-0">
            <Avatar name={person.name} />
            <span className="grid min-w-0 flex-1 leading-snug">
              <b>{person.name}</b>
              <span className="text-muted text-sm">{person.role}</span>
            </span>
            <StatusTag tone="good">Verified</StatusTag>
          </li>
        ))}
      </ul>
    </PictureWindow>
  );
}
