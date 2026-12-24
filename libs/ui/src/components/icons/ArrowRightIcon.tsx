import type { IconProps } from './IconProps';
import StrokeIcon from './StrokeIcon';

/** Forward, into the page a link leads to. */
export default function ArrowRightIcon(props: IconProps) {
  return (
    <StrokeIcon {...props}>
      <path d="m12 5 7 7-7 7" />
      <path d="M5 12h14" />
    </StrokeIcon>
  );
}
