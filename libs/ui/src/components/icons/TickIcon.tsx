import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

export default function TickIcon(props: IconProps) {
  return (
    <StrokeIcon viewBox="0 0 16 16" {...props}>
      <path d="M3.5 8.5l3 3 6-7" />
    </StrokeIcon>
  );
}
