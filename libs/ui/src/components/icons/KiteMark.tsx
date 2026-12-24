import type { IconProps } from './IconProps';

/** The Leadoko mark: a circle in two brand reds. Decorative unless a `title` is given. */
export default function KiteMark({ title, ...props }: IconProps & { title?: string }) {
  return (
    <svg viewBox="-48 -64 96 128" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} {...props}>
      {title ? <title>{title}</title> : null}
      <KiteFacets />
    </svg>
  );
}

/** The mark's paths on their own, for drawing inside another <svg> (the landing page sky). */
export function KiteFacets() {
  return (
    <>
      <path d="M-31.1 31.1 A44 44 0 0 1 31.1 -31.1 Z" className="fill-kite-light" />
      <path d="M31.1 -31.1 A44 44 0 0 1 -31.1 31.1 Z" className="fill-kite" />
    </>
  );
}
