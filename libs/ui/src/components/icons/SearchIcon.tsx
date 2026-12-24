import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Magnifying glass. */
export default function SearchIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </StrokeIcon>
  );
}
