import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** A cross, for closing. */
export default function CloseIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </StrokeIcon>
  );
}
