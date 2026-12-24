/** Pure maths for the kite scene. No DOM writes, easy to reason about. */

export type Point = { x: number; y: number };

/**
 * Smooth curve through every point: centripetal Catmull-Rom, written as cubic
 * Béziers. "Centripetal" keeps the curve free of hooks and kinks where points
 * bunch up (the sweep into the first knot is dense).
 */
export function smoothPath(points: readonly Point[]): string {
  if (points.length === 0) return '';

  const knotGap = (a: Point, b: Point) => Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)) || 1e-4;
  const [first] = points;
  let d = `M${first.x.toFixed(1)},${first.y.toFixed(1)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;

    const t01 = knotGap(p0, p1);
    const t12 = knotGap(p1, p2);
    const t23 = knotGap(p2, p3);

    const tangent = (a: Point, b: Point, c: Point, ab: number, bc: number, axis: 'x' | 'y') =>
      c[axis] - b[axis] + bc * ((b[axis] - a[axis]) / ab - (c[axis] - a[axis]) / (ab + bc));

    const m1 =
      p0 === p1
        ? { x: p2.x - p1.x, y: p2.y - p1.y }
        : { x: tangent(p0, p1, p2, t01, t12, 'x'), y: tangent(p0, p1, p2, t01, t12, 'y') };
    const m2 =
      p3 === p2
        ? { x: p2.x - p1.x, y: p2.y - p1.y }
        : {
            x: p2.x - p1.x + t12 * ((p3.x - p2.x) / t23 - (p3.x - p1.x) / (t12 + t23)),
            y: p2.y - p1.y + t12 * ((p3.y - p2.y) / t23 - (p3.y - p1.y) / (t12 + t23)),
          };

    d += ` C${(p1.x + m1.x / 3).toFixed(1)},${(p1.y + m1.y / 3).toFixed(1)} ${(p2.x - m2.x / 3).toFixed(1)},${(p2.y - m2.y / 3).toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }

  return d;
}

/** Point on a cubic Bézier at t (0..1). */
export function cubicAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** Where `element` sits inside `stage`, at fractions (fx, fy) of its box. */
export function positionIn(stage: HTMLElement, element: Element, fx = 0.5, fy = 0.5): Point {
  const box = element.getBoundingClientRect();
  const stageBox = stage.getBoundingClientRect();

  return {
    x: box.left - stageBox.left + box.width * fx,
    y: box.top - stageBox.top + box.height * fy,
  };
}

/** Length along `path` (between `from` and `to`) where it first reaches height `y`. Binary search, 18 steps. */
export function lengthAtY(path: SVGPathElement, y: number, from: number, to: number): number {
  let low = from;
  let high = to;

  for (let step = 0; step < 18; step++) {
    const middle = (low + high) / 2;
    if (path.getPointAtLength(middle).y < y) low = middle;
    else high = middle;
  }

  return low;
}

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Point on a quadratic Bézier at t (0..1). */
export function quadraticAt(start: Point, control: Point, end: Point, t: number): Point {
  const u = 1 - t;

  return {
    x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
    y: u * u * start.y + 2 * u * t * control.y + t * t * end.y,
  };
}
