import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Down arrow, for something that opens a list. */
export default function ChevronDownIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="m6 9 6 6 6-6" />
    </StrokeIcon>
  );
}
