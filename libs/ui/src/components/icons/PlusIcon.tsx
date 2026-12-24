import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Plus, for "Add". */
export default function PlusIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="M12 5v14M5 12h14" />
    </StrokeIcon>
  );
}
