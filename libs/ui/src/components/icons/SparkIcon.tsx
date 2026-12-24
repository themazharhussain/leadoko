import type { IconProps } from './IconProps';

/** The little four-point sparkle on "Write it for me". Filled, brand violet. */
export default function SparkIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[15px] shrink-0 fill-brand" {...props}>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  );
}
