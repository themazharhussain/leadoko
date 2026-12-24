'use client';

import { KiteFacets } from '@leadoko/ui/components/icons';
import { type ReactNode, type RefObject, useEffect, useId, useMemo, useRef } from 'react';
import { KiteContext, type KiteControls } from './KiteContext';
import { type KiteParts, KiteScene } from './scene';

/**
 * The home page "stage": an open sky with one kite flying top right. Its line
 * runs down the page's left edge, with a knot at every section.
 * Wraps the page content; sections mark anchor points with data-kite-* attributes.
 */
export default function KiteStage({ children }: { children: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<KiteScene | null>(null);
  const gradientId = useId();
  const parts: PartRefs = {
    svg: useRef<SVGSVGElement>(null),
    horizon: useRef<SVGLinearGradientElement>(null),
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
      {/*
       * overflow-clip (not hidden) so the sticky header still sticks inside the stage. isolate: the night sky sits
       * behind the line (-z-10) and positioned content, later in the page, paints over it.
       */}
      <div ref={stageRef} className="relative isolate overflow-clip">
        <svg ref={parts.svg} aria-hidden className="pointer-events-none absolute top-0 left-0 z-0">
          {/* The line is pale over the night sky and dark below it; the scene moves the change to the foot of the sky. */}
          <defs>
            <linearGradient ref={parts.horizon} id={gradientId} gradientUnits="userSpaceOnUse" x1={0} x2={0}>
              <stop data-mode="dark" offset={0} stopColor="var(--string)" />
              <stop offset={1} stopColor="var(--string)" />
            </linearGradient>
          </defs>
          <path ref={parts.string} fill="none" stroke={`url(#${gradientId})`} strokeWidth={1.25} />
          <path
            ref={parts.tail}
            data-mode="dark"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
          <path
            ref={parts.progress}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2}
            strokeLinecap="butt"
            strokeDasharray="0 1e6"
          />
          <g ref={parts.dots} data-mode="dark" />
          <path ref={parts.heroStretch} fill="none" stroke="none" />
          <g ref={parts.marker} opacity={0}>
            <circle r={13} fill="var(--accent)" opacity={0.18} />
            <circle r={5.5} fill="var(--accent)" />
          </g>
          <g ref={parts.kite}>
            <g transform="scale(.5)">
              <KiteFacets />
            </g>
          </g>
        </svg>

        {children}
      </div>
    </KiteContext>
  );
}

type PartRefs = { [K in keyof KiteParts]: RefObject<KiteParts[K] | null> };

/** Every SVG part once mounted, or null if any is missing. */
function resolveParts(refs: PartRefs): KiteParts | null {
  const { svg, horizon, string, tail, progress, marker, dots, heroStretch, kite } = refs;
  if (!svg.current || !horizon.current || !string.current || !tail.current || !progress.current) return null;
  if (!marker.current || !dots.current || !heroStretch.current || !kite.current) return null;

  return {
    svg: svg.current,
    horizon: horizon.current,
    string: string.current,
    tail: tail.current,
    progress: progress.current,
    marker: marker.current,
    dots: dots.current,
    heroStretch: heroStretch.current,
    kite: kite.current,
  };
}
