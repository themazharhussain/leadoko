import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** A line paper plane, for campaigns and sending. */
export default function SendIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M21 3 10.5 13.5" />
      <path d="M21 3 14.5 21l-4-7.5L3 9.5 21 3Z" />
    </StrokeIcon>
  );
}
