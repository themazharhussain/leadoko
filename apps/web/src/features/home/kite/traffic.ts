import { type Point, quadraticAt } from './geometry';

/**
 * The little people on the kite line: grey contacts climb up to the kite, and
 * now and then an orange "yes" comes back down. A delivered yes can hop off the
 * line into the launch preview (see `deliver`).
 *
 * Markup below is constant, never user text, so building it as a string is safe.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const person = (fill: string) =>
  `<path d="M0 -2.6m-2.3 0a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0" fill="${fill}"/><path d="M-3.9 4.4c.5-2.3 2.1-3.4 3.9-3.4s3.4 1.1 3.9 3.4z" fill="${fill}"/>`;

const CONTACT_MARKUP = `<circle r="8" fill="var(--panel)" stroke="var(--muted)" stroke-width="1"/>${person('var(--muted)')}`;
const YES_MARKUP = `<circle r="13" fill="none" stroke="var(--accent)" stroke-opacity=".35"/><circle r="8.5" fill="var(--accent)"/>${person('var(--color-on-accent)')}`;

type Direction = 'up' | 'down';

type Dot = {
  element: SVGGElement;
  direction: Direction;
  /** 0 at the start of its trip, 1 at the end. */
  progress: number;
  /** Pixels per second along the line. */
  speed: number;
  onArrive?: () => void;
};

type Flyer = {
  element: SVGGElement;
  from: Point;
  to: Point;
  progress: number;
  onLand: () => void;
};

const SPEED = { up: 80, down: 115, burstUp: 190, delivery: 300 } as const;

export class KiteTraffic {
  private dots: Dot[] = [];
  private flyers: Flyer[] = [];
  private untilNextUp = 0.4;
  private untilNextDown = 2.2;
  private burstSecondsLeft = 0;

  constructor(private readonly layer: SVGGElement) {}

  /** A rush of contacts climbing the line, while a search "runs". */
  burst(seconds: number): void {
    this.burstSecondsLeft = seconds;
  }

  /** Send a yes down the line; `onLand` runs when it reaches the target. */
  deliver(onLand: () => void): void {
    this.addDot('down', SPEED.delivery, onLand);
  }

  /**
   * Advance every dot by `dt` seconds.
   * `along(distance)` maps a distance from the kite to a point on the line;
   * `lineLength` is the hero stretch of line; `landing` is where a delivered yes hops to.
   */
  step(dt: number, along: (distance: number) => Point, lineLength: number, landing: () => Point): void {
    this.spawn(dt);
    this.moveDots(dt, along, lineLength, landing);
    this.moveFlyers(dt);
  }

  private spawn(dt: number): void {
    this.untilNextUp -= dt;
    this.untilNextDown -= dt;

    const bursting = this.burstSecondsLeft > 0;
    if (bursting) {
      this.burstSecondsLeft -= dt;
      this.untilNextUp = Math.min(this.untilNextUp, 0.14);
    }

    if (this.untilNextUp <= 0) {
      this.untilNextUp = bursting ? 0.11 + Math.random() * 0.06 : 0.8 + Math.random() * 0.7;
      this.addDot('up', bursting ? SPEED.burstUp : SPEED.up);
    }

    if (this.untilNextDown <= 0) {
      this.untilNextDown = 5 + Math.random() * 4;
      this.addDot('down', SPEED.down);
    }
  }

  private moveDots(dt: number, along: (distance: number) => Point, lineLength: number, landing: () => Point): void {
    for (let i = this.dots.length - 1; i >= 0; i--) {
      const dot = this.dots[i];
      dot.progress += (dt * dot.speed) / Math.max(lineLength, 1);

      if (dot.progress >= 1) {
        this.dots.splice(i, 1);
        if (dot.direction === 'down' && dot.onArrive) this.launchFlyer(dot, along(lineLength), landing());
        else dot.element.remove();
        continue;
      }

      const distance = dot.direction === 'up' ? (1 - dot.progress) * lineLength : dot.progress * lineLength;
      const at = along(distance);
      const fade = Math.max(0, Math.min(1, dot.progress / 0.1, (1 - dot.progress) / 0.12));
      const opacity = dot.onArrive && dot.progress > 0.5 ? 1 : fade;

      dot.element.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
      dot.element.setAttribute('opacity', opacity.toFixed(2));
    }
  }

  private launchFlyer(dot: Dot, from: Point, to: Point): void {
    dot.element.setAttribute('opacity', '1');
    this.flyers.push({ element: dot.element, from, to, progress: 0, onLand: dot.onArrive ?? (() => {}) });
  }

  /** The delivered yes arcs off the line into the reply card. */
  private moveFlyers(dt: number): void {
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const flyer = this.flyers[i];
      flyer.progress += dt / 0.6;

      const t = Math.min(1, flyer.progress);
      const eased = 1 - (1 - t) ** 3;
      const control = { x: (flyer.from.x + flyer.to.x) / 2, y: Math.min(flyer.from.y, flyer.to.y) - 120 };
      const at = quadraticAt(flyer.from, control, flyer.to, eased);
      const scale = 1 + Math.sin(t * Math.PI) * 0.35;

      flyer.element.setAttribute(
        'transform',
        `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) scale(${scale.toFixed(3)})`
      );

      if (t >= 1) {
        flyer.element.remove();
        this.flyers.splice(i, 1);
        flyer.onLand();
      }
    }
  }

  private addDot(direction: Direction, speed: number, onArrive?: () => void): void {
    const element = document.createElementNS(SVG_NS, 'g');
    element.innerHTML = direction === 'up' ? CONTACT_MARKUP : YES_MARKUP;
    element.setAttribute('opacity', '0');
    this.layer.appendChild(element);

    this.dots.push({ element, direction, progress: 0, speed, onArrive });
  }
}
