import { clamp, cubicAt, lengthAtY, type Point, positionIn, smoothPath } from './geometry';
import { KITE_ATTR, MOBILE_MAX_WIDTH } from './selectors';
import { KiteTraffic } from './traffic';

/** The SVG parts the scene draws into, rendered by <KiteSky>. */
export type KiteParts = {
  svg: SVGSVGElement;
  /** The line's colour change, from night sky to page. */
  horizon: SVGLinearGradientElement;
  string: SVGPathElement;
  tail: SVGPathElement;
  progress: SVGPathElement;
  marker: SVGGElement;
  dots: SVGGElement;
  /** Invisible path: kite to the end of the hero, used to measure the hero stretch. */
  heroStretch: SVGPathElement;
  kite: SVGGElement;
};

type Layout = {
  /** Line points after the kite: vias, then a wiggle between every section knot. */
  line: Point[];
  vias: Point[];
  knots: Element[];
  knotYs: number[];
  kiteBase: Point;
  heroBottom: number;
  stageTop: number;
  stageWidth: number;
  scale: number;
  mobile: boolean;
};

const GRAB_RADIUS = 80;
const REGRAB_DELAY_MS = 1200;
const SPRING = 0.05;
const DAMPING = 0.84;
const SWEEP_STEPS = 32;
/** From this width the line has a margin of its own beside the page column, so it can sway between knots. */
const ROOMY_WIDTH = 1280;

/**
 * Draws the kite, its line, the scroll marker and the traffic, every frame.
 *
 * Desktop: the kite bobs in the wind; with a fine pointer you can grab it.
 * Phones: no kite, just the line from the first section with the scroll marker.
 * Reduced motion: drawn once, then only on scroll.
 */
export class KiteScene {
  private layout: Layout | null = null;
  private readonly traffic: KiteTraffic;
  private readonly startedAt = performance.now();
  private lastFrame = performance.now();
  private frame = 0;

  // Kite physics
  private lift = 0;
  private liftTarget = 0;
  private offset: Point = { x: 0, y: 0 };
  private velocity: Point = { x: 0, y: 0 };
  private kitePosition: Point = { x: -999, y: -999 };

  // Pointer
  private held = false;
  private pointer: Point | null = null;
  private releasedAt = 0;

  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly stage: HTMLElement,
    private readonly parts: KiteParts,
    private readonly reducedMotion: boolean
  ) {
    this.traffic = new KiteTraffic(parts.dots);
  }

  start(): void {
    this.measure();
    this.listen();

    if (this.reducedMotion) this.draw(performance.now());
    else this.frame = requestAnimationFrame(this.loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    for (const cleanup of this.cleanups) cleanup();
    document.documentElement.style.cursor = '';
  }

  /** Lift the kite up (negative) while a search runs, back to 0 after. */
  setLift(pixels: number): void {
    this.liftTarget = pixels;
  }

  burst(seconds: number): void {
    this.traffic.burst(seconds);
  }

  /** A yes travels down the line and lands in the preview; runs `onLand` then (or at once with reduced motion). */
  deliver(onLand: () => void): void {
    if (this.reducedMotion || document.hidden || this.layout?.mobile) {
      onLand();
      return;
    }

    let landed = false;
    const landOnce = () => {
      if (landed) return;
      landed = true;
      onLand();
    };

    this.traffic.deliver(landOnce);
    window.setTimeout(landOnce, 4500);
  }

  /* ── layout ──────────────────────────────────────────────────────────── */

  private measure = (): void => {
    const { stage, parts } = this;
    const width = stage.clientWidth;
    const height = stage.scrollHeight;
    const mobile = width < MOBILE_MAX_WIDTH;

    parts.svg.setAttribute('width', String(width));
    parts.svg.setAttribute('height', String(height));
    parts.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    const spot = stage.querySelector(`[${KITE_ATTR.spot}]`);
    const hero = stage.querySelector(`[${KITE_ATTR.hero}]`);
    if (!spot || !hero) return;

    const vias = Array.from(stage.querySelectorAll(`[${KITE_ATTR.via}]`))
      .filter((element) => getComputedStyle(element).display !== 'none')
      .map((element) => positionIn(stage, element));
    const knots = Array.from(stage.querySelectorAll(`[${KITE_ATTR.knot}]`));
    const knotPoints = knots.map((element) => positionIn(stage, element));

    const horizonY = positionIn(stage, stage.querySelector(`[${KITE_ATTR.horizon}]`) ?? hero, 0.5, 1).y;
    parts.horizon.setAttribute('y1', String(horizonY - 1));
    parts.horizon.setAttribute('y2', String(horizonY + 1));

    this.layout = {
      line: mobile ? knotPoints : this.lineThrough(vias, knotPoints, width),
      vias,
      knots,
      knotYs: knotPoints.map((point) => point.y),
      kiteBase: positionIn(stage, spot, 0.5, mobile ? 0.42 : 0.3),
      heroBottom: positionIn(stage, hero, 0.5, 1).y,
      stageTop: stage.getBoundingClientRect().top + window.scrollY,
      stageWidth: width,
      scale: mobile ? 0.72 : 1.7,
      mobile,
    };

    if (this.reducedMotion) this.draw(performance.now());
  };

  /** Vias, then one smooth sweep down into the first knot, then a gentle wiggle between each knot. */
  private lineThrough(vias: Point[], knots: Point[], width: number): Point[] {
    const line = [...vias];
    const [firstKnot] = knots;
    const lastVia = vias.at(-1);
    if (!firstKnot || !lastVia) return line;

    const amplitude = width < ROOMY_WIDTH ? 3 : 14;

    // The sweep leaves the hero straight down and arrives at the first knot straight from above, with no kink.
    const drop = Math.max(80, firstKnot.y - lastVia.y);
    const leave = { x: lastVia.x, y: lastVia.y + drop * 0.75 };
    const arrive = { x: firstKnot.x, y: firstKnot.y - drop * 0.75 };
    for (let step = 1; step < SWEEP_STEPS; step++)
      line.push(cubicAt(lastVia, leave, arrive, firstKnot, step / SWEEP_STEPS));

    knots.forEach((knot, index) => {
      if (index > 0) {
        const previous = knots[index - 1];
        line.push({ x: knot.x + (index % 2 ? amplitude : -amplitude), y: (previous.y + knot.y) / 2 });
      }
      line.push(knot);
    });

    return line;
  }

  /* ── events ──────────────────────────────────────────────────────────── */

  private listen(): void {
    const observer = new ResizeObserver(this.measure);
    observer.observe(this.stage);
    this.cleanups.push(() => observer.disconnect());

    this.on(window, 'resize', this.measure);
    document.fonts?.ready.then(this.measure);

    if (this.reducedMotion) {
      this.on(window, 'scroll', () => this.draw(performance.now()), { passive: true });
      return;
    }

    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!finePointer) return;

    this.on(document, 'pointermove', this.handlePointerMove);
    this.on(document.documentElement, 'mouseleave', this.letGo);
    this.on(window, 'blur', this.letGo);
    this.on(document, 'pointerdown', () => this.held && this.letGo());
  }

  private on(
    target: EventTarget,
    type: string,
    handler: EventListener | ((event: never) => void),
    options?: AddEventListenerOptions
  ) {
    target.addEventListener(type, handler as EventListener, options);
    this.cleanups.push(() => target.removeEventListener(type, handler as EventListener, options));
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.layout) return;

    const box = this.stage.getBoundingClientRect();
    this.pointer = { x: event.clientX - box.left, y: event.clientY - box.top };

    const near =
      Math.hypot(this.pointer.x - this.kitePosition.x, this.pointer.y - this.kitePosition.y) <
      GRAB_RADIUS * this.layout.scale;

    if (this.held && this.pointer.y > this.layout.heroBottom + 220) {
      this.letGo();
      return;
    }
    if (!this.held && near && performance.now() - this.releasedAt > REGRAB_DELAY_MS) this.held = true;

    document.documentElement.style.cursor = this.held ? 'grabbing' : near ? 'grab' : '';
  };

  private letGo = (): void => {
    if (this.held) {
      this.held = false;
      this.releasedAt = performance.now();
    }
    document.documentElement.style.cursor = '';
  };

  /* ── drawing ─────────────────────────────────────────────────────────── */

  private loop = (now: number): void => {
    this.draw(now);
    this.frame = requestAnimationFrame(this.loop);
  };

  private draw(now: number): void {
    const layout = this.layout;
    if (!layout || layout.line.length < 2) return;

    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    if (layout.mobile) {
      this.drawMobile(layout);
      return;
    }

    this.showFlyingParts(true);
    const anchor = this.moveKite(layout, now);
    const anchored = [anchor, ...layout.line];
    this.parts.string.setAttribute('d', smoothPath(anchored));
    this.parts.heroStretch.setAttribute('d', smoothPath([anchor, ...layout.vias]));

    const heroLength = this.parts.heroStretch.getTotalLength();
    this.drawScrollProgress(layout, heroLength, layout.heroBottom, 1);

    if (!this.reducedMotion && layout.vias.length > 0) {
      this.traffic.step(
        dt,
        (distance) => this.parts.string.getPointAtLength(distance),
        heroLength,
        () => this.landingPoint()
      );
    }
  }

  private drawMobile(layout: Layout): void {
    this.showFlyingParts(false);
    this.parts.string.setAttribute('d', smoothPath(layout.line));
    this.drawScrollProgress(layout, 0, layout.line[0].y, 0.8);
  }

  /** The orange marker rides the line to the middle of the screen; knots above it light up. */
  private drawScrollProgress(layout: Layout, startLength: number, startY: number, markerScale: number): void {
    const { string, progress, marker } = this.parts;
    const target = window.scrollY + window.innerHeight * 0.5 - layout.stageTop;
    const total = string.getTotalLength();

    if (target > startY) {
      const reached = lengthAtY(string, target, startLength, total);
      const at = string.getPointAtLength(reached);

      marker.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) scale(${markerScale})`);
      marker.setAttribute('opacity', '1');
      progress.setAttribute('d', string.getAttribute('d') ?? '');
      progress.setAttribute(
        'stroke-dasharray',
        `0 ${startLength.toFixed(1)} ${Math.max(0, reached - startLength).toFixed(1)} ${(total + 10).toFixed(1)}`
      );
    } else {
      marker.setAttribute('opacity', '0');
      progress.setAttribute('stroke-dasharray', '0 1e6');
    }

    layout.knots.forEach((knot, index) => {
      knot.toggleAttribute('data-on', layout.knotYs[index] <= target + 8);
    });
  }

  /** Spring towards the pointer while held, bob in the wind otherwise. Returns where the line attaches. */
  private moveKite(layout: Layout, now: number): Point {
    const t = (now - this.startedAt) / 1000;
    this.lift += (this.liftTarget - this.lift) * 0.035;

    const target =
      this.held && this.pointer
        ? { x: this.pointer.x - layout.kiteBase.x, y: this.pointer.y - layout.kiteBase.y }
        : { x: 0, y: 0 };

    this.velocity = {
      x: (this.velocity.x + (target.x - this.offset.x) * SPRING) * DAMPING,
      y: (this.velocity.y + (target.y - this.offset.y) * SPRING) * DAMPING,
    };
    this.offset = { x: this.offset.x + this.velocity.x, y: this.offset.y + this.velocity.y };

    const calm = this.held ? 0.35 : 1;
    const kite = {
      x: clamp(
        layout.kiteBase.x + this.offset.x + (Math.sin(t * 0.6) * 12 + Math.sin(t * 1.7) * 3) * calm,
        30,
        layout.stageWidth - 30
      ),
      y: clamp(
        layout.kiteBase.y + this.offset.y + Math.cos(t * 0.8) * 7 * calm + this.lift,
        30,
        layout.heroBottom - 40
      ),
    };
    this.kitePosition = kite;

    const tilt = clamp(this.velocity.x * 1.6, -28, 28);
    const rotation = ((Math.sin(t * 0.7) * 6 * calm + Math.sin(t * 2.1) * 1.5 + tilt) * Math.PI) / 180;
    const local = (lx: number, ly: number): Point => ({
      x: kite.x + (lx * Math.cos(rotation) - ly * Math.sin(rotation)) * layout.scale,
      y: kite.y + (lx * Math.sin(rotation) + ly * Math.cos(rotation)) * layout.scale,
    });

    this.parts.kite.setAttribute(
      'transform',
      `translate(${kite.x.toFixed(1)} ${kite.y.toFixed(1)}) rotate(${((rotation * 180) / Math.PI).toFixed(2)}) scale(${layout.scale})`
    );
    // The line and the tail both hang from the kite's lower point.
    const bridle = local(2.2, 8.3);
    this.drawTail(bridle, t, layout.scale);

    return bridle;
  }

  private drawTail(start: Point, t: number, scale: number): void {
    const points: Point[] = [];
    for (let i = 0; i < 9; i++) {
      const sway = Math.min(1, i / 8);
      points.push({
        x: start.x + i * 5 * scale + Math.sin(t * 3 - i * 0.8) * 8 * scale * sway - this.velocity.x * i * 0.9,
        y: start.y + i * 9.5 * scale - this.velocity.y * i * 0.4,
      });
    }
    this.parts.tail.setAttribute('d', smoothPath(points));
  }

  private landingPoint(): Point {
    const landing = this.stage.querySelector(`[${KITE_ATTR.landing}]`);
    if (!landing) return { x: 0, y: 0 };

    const point = positionIn(this.stage, landing, 0.08, 1);
    return { x: point.x, y: point.y + 34 };
  }

  private showFlyingParts(visible: boolean): void {
    const display = visible ? '' : 'none';
    for (const part of [this.parts.kite, this.parts.tail, this.parts.dots]) part.style.display = display;
  }
}
