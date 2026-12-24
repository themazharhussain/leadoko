import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** A line kite, for campaigns. */
export default function KiteIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M19 3 5 13l6-1z" />
      <path d="M19 3l-3 18-5-9M11 12 7 21" />
    </StrokeIcon>
  );
}
