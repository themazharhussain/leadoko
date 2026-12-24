import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Three lines, opens the menu on phones. */
export default function MenuIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </StrokeIcon>
  );
}
