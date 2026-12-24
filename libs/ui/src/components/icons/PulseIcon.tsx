import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Heartbeat line, for jobs and errors. */
export default function PulseIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />
    </StrokeIcon>
  );
}
