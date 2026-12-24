import type { IconProps } from './IconProps';

// Microsoft's own colours, which their brand rules require; the one place raw colours belong.
/** The Microsoft four squares, for picking Microsoft as the provider. */
export default function MicrosoftLogo(props: IconProps) {
  return (
    <svg viewBox="0 0 23 23" aria-hidden className="size-[22px] shrink-0" {...props}>
      <path fill="#F35325" d="M1 1h10v10H1z" />
      <path fill="#81BC06" d="M12 1h10v10H12z" />
      <path fill="#05A6F0" d="M1 12h10v10H1z" />
      <path fill="#FFBA08" d="M12 12h10v10H12z" />
    </svg>
  );
}
