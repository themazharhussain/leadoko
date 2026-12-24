import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Back to the page before. */
export default function ArrowLeftIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </StrokeIcon>
  );
}
