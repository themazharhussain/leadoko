'use client';

import { KiteFacets } from '@leadoko/ui/components/icons';
import { type ReactNode, type RefObject, useEffect, useMemo, useRef } from 'react';
import { KiteContext, type KiteControls } from './KiteContext';
import { type KiteParts, KiteScene } from './scene';

/**
 * The home page "stage": an open sky with one kite flying top right. Its line
 * runs down the page and every section hangs off a knot on it.
 * Wraps the page content; sections mark anchor points with data-kite-* attributes.
 */
export default function KiteStage({ children }: { children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<KiteScene | null>(null);
  const parts: PartRefs = {
    svg: useRef<SVGSVGElement>(null),
    string: useRef<SVGPathElement>(null),
    tail: useRef<SVGPathElement>(null),
    progress: useRef<SVGPathElement>(null),
    marker: useRef<SVGGElement>(null),
    dots: useRef<SVGGElement>(null),
    heroStretch: useRef<SVGPathElement>(null),
    kite: useRef<SVGGElement>(null),
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: refs are stable; the scene is built once per mount.
  useEffect(() => {
    const stage = stageRef.current;
    const resolved = resolveParts(parts);
    if (!stage || !resolved) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new KiteScene(stage, resolved, reducedMotion);
    sceneRef.current = scene;
    scene.start();

    return () => {
      scene.stop();
      sceneRef.current = null;
    };
  }, []);

  const controls = useMemo<KiteControls>(
    () => ({
      setLift: (pixels) => sceneRef.current?.setLift(pixels),
      burst: (seconds) => sceneRef.current?.burst(seconds),
      deliver: (onLand) => (sceneRef.current ? sceneRef.current.deliver(onLand) : onLand()),
    }),
    []
  );

  return (
    <KiteContext value={controls}>
      {/* overflow-clip (not hidden) so the sticky header still sticks inside the stage. */}
      <div ref={stageRef} className="relative overflow-clip">
        <Stars />

        <svg ref={parts.svg} aria-hidden className="pointer-events-none absolute top-0 left-0 z-0">
          <path ref={parts.string} fill="none" stroke="var(--string)" strokeWidth={1.25} />
          <path ref={parts.tail} fill="none" stroke="var(--ink)" strokeWidth={1.2} strokeLinecap="round" />
          <path
            ref={parts.progress}
            fill="none"
            stroke="var(--red)"
            strokeWidth={2}
            strokeLinecap="butt"
            strokeDasharray="0 1e6"
          />
          <g ref={parts.dots} />
          <path ref={parts.heroStretch} fill="none" stroke="none" />
          <g ref={parts.marker} opacity={0}>
            <circle r={13} fill="var(--red)" opacity={0.18} />
            <circle r={5.5} fill="var(--red)" />
          </g>
          <g ref={parts.kite}>
            <g transform="scale(.5)">
              <KiteFacets />
            </g>
          </g>
        </svg>

        <div className="relative z-10">{children}</div>
      </div>
    </KiteContext>
  );
}

type PartRefs = { [K in keyof KiteParts]: RefObject<KiteParts[K] | null> };

/** Every SVG part once mounted, or null if any is missing. */
function resolveParts(refs: PartRefs): KiteParts | null {
  const { svg, string, tail, progress, marker, dots, heroStretch, kite } = refs;
  if (!svg.current || !string.current || !tail.current || !progress.current) return null;
  if (!marker.current || !dots.current || !heroStretch.current || !kite.current) return null;

  return {
    svg: svg.current,
    string: string.current,
    tail: tail.current,
    progress: progress.current,
    marker: marker.current,
    dots: dots.current,
    heroStretch: heroStretch.current,
    kite: kite.current,
  };
}

const STAR_FIELD = [
  '1.2px 1.2px at 12% 14%',
  '1px 1px at 28% 32%',
  '1.4px 1.4px at 47% 9%',
  '1px 1px at 63% 26%',
  '1.2px 1.2px at 81% 12%',
  '1px 1px at 92% 40%',
  '1px 1px at 37% 55%',
  '1.2px 1.2px at 6% 48%',
  '1px 1px at 72% 60%',
]
  .map((star) => `radial-gradient(${star}, var(--ink) 50%, transparent 51%)`)
  .join(',');

/** Faint stars, visible in dark mode only (opacity follows the --stars token). */
function Stars() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 h-[900px] opacity-(--stars) transition-opacity duration-600 [mask-image:linear-gradient(#000,transparent)]"
      style={{ backgroundImage: STAR_FIELD }}
    />
  );
}
