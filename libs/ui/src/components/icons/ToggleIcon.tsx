import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** A switch, for controls. */
export default function ToggleIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <rect x="3" y="7" width="18" height="10" rx="5" />
      <circle cx="16" cy="12" r="2.6" />
    </StrokeIcon>
  );
}
