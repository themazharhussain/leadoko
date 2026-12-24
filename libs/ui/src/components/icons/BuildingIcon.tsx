import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Office building, for workspaces. */
export default function BuildingIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <rect x="4" y="3" width="11" height="18" rx="1.5" />
      <path d="M15 9h4.5a.5.5 0 0 1 .5.5V21M8 7h3M8 11h3M8 15h3" />
    </StrokeIcon>
  );
}
