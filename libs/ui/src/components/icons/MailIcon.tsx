import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Envelope, for mailboxes. */
export default function MailIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </StrokeIcon>
  );
}
