/**
 * The kite scene finds its anchor points in the page by these data attributes,
 * so the sections stay plain markup and only mark where the line goes.
 */
export const KITE_ATTR = {
  /** Where the kite flies (the hero's right column). */
  spot: 'data-kite-spot',
  /** The hero block; the kite can't be dragged far below it. */
  hero: 'data-kite-hero',
  /** The night sky; the line changes colour where it ends. */
  horizon: 'data-kite-horizon',
  /** Points the line passes through after the kite. Hidden ones (display:none) are skipped. */
  via: 'data-kite-via',
  /** A knot on the line for each section. Gets `data-on` once scrolled past. */
  knot: 'data-kite-knot',
  /** Where a delivered "yes" lands (the launch preview log). */
  landing: 'data-kite-landing',
} as const;

export const MOBILE_MAX_WIDTH = 860;
