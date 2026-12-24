import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Inbox tray. */
export default function InboxIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 13.5 5.6 5.5A2 2 0 0 1 7.5 4h9a2 2 0 0 1 1.9 1.5L21 13.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5" />
    </StrokeIcon>
  );
}
