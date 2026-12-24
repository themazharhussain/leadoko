import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Points into a row that opens. */
export default function ChevronRightIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="m9 6 6 6-6 6" />
    </StrokeIcon>
  );
}
