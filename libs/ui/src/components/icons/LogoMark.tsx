import type { IconProps } from './IconProps';

/** The Leadoko mark: a violet rounded square with a white send arrow. Decorative unless a `title` is given. */
export default function LogoMark({ title, ...props }: IconProps & { title?: string }) {
  return (
    <svg viewBox="0 0 32 32" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} {...props}>
      {title ? <title>{title}</title> : null}
      <rect width="32" height="32" rx="9" className="fill-brand" />
      <path
        d="M8.5 15.2 23.2 8.8c.8-.35 1.6.45 1.25 1.25L18.1 24.7c-.38.88-1.64.82-1.93-.1l-1.5-4.9a1 1 0 0 0-.65-.65l-4.9-1.5c-.92-.29-.98-1.55-.1-1.93Z"
        className="fill-white"
      />
      <path d="m14.3 18 4.4-4.4" className="stroke-brand" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
