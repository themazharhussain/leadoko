import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** House, for an overview. */
export default function HomeIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 11 12 4l8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19.5z" />
    </StrokeIcon>
  );
}
