import { OrgChartRect } from './model';

export interface Point {
  x: number;
  y: number;
}

/** Something that must stay where it is on screen while the chart changes around it. */
interface Pin {
  /** Where that something is now. */
  locate: () => Point | null;
  /** Where it should be. */
  target: Point;
}

export interface ViewportOptions {
  zoom: () => number;
  setZoom: (zoom: number) => void;
  /** Whether a new zoom level still has to be rendered. */
  isZoomPending: () => boolean;
  /** Whether the wheel zooms without a modifier key. */
  wheelZoom: () => boolean;
  /** Called when another part of the chart may have come into view. */
  onViewChange: () => void;
}

/** Safari reports trackpad pinches with its own event. */
interface GestureEvent extends UIEvent {
  scale: number;
  clientX: number;
  clientY: number;
}

const WHEEL_SPEED = 0.01;
/** A mouse wheel reports far bigger steps than a trackpad. This keeps one notch near 20%. */
const MAX_WHEEL_STEP = 20;
const LINE_HEIGHT = 16;
/** How close to the edge a dragged card starts to scroll the chart. */
const EDGE_SIZE = 48;
const MAX_EDGE_SPEED = 16;

/** Scrolls, pans and zooms the area the chart is shown in. */
export class Viewport {
  private readonly listeners = new AbortController();
  private readonly resizeObserver: ResizeObserver | undefined;
  private pin: Pin | undefined;
  private isPinching = false;

  constructor(
    private readonly scroller: HTMLElement,
    private readonly surface: HTMLElement,
    private readonly options: ViewportOptions,
  ) {
    const { signal } = this.listeners;
    // Registered by hand because Angular would check the chart on every single scroll step.
    const active = { signal, passive: false };
    scroller.addEventListener('wheel', (event) => this.onWheel(event), active);
    scroller.addEventListener('pointerdown', (event) => this.onPointerDown(event), { signal });
    scroller.addEventListener('touchstart', (event) => this.onTouchStart(event), active);
    scroller.addEventListener(
      'gesturestart',
      (event) => this.onGestureStart(event as GestureEvent),
      active,
    );
    scroller.addEventListener('scroll', () => options.onViewChange(), { signal, passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => options.onViewChange());
      this.resizeObserver.observe(scroller);
    }
  }

  /** Keeps an element in place through the next changes, until `release` is called. */
  pinElement(find: () => Element | undefined): void {
    const locate = () => {
      const element = find();
      return element ? centerOf(element.getBoundingClientRect()) : null;
    };
    const target = locate();
    this.pin = target ? { locate, target } : undefined;
  }

  /** Keeps the middle of the view in place, unless something else is pinned already. */
  pinCenterByDefault(): void {
    this.pin ??= this.pinAt(centerOf(this.scroller.getBoundingClientRect()));
  }

  /** Scrolls the pinned thing back to its place. */
  hold(): void {
    const current = this.pin?.locate();
    if (this.pin && current) {
      this.scrollBy(current.x - this.pin.target.x, current.y - this.pin.target.y);
    }
  }

  release(): void {
    this.pin = undefined;
  }

  /** Scrolls an element to the middle, and the chart itself into the page's view. */
  center(element: Element): void {
    this.scroller.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const from = centerOf(element.getBoundingClientRect());
    const to = centerOf(this.scroller.getBoundingClientRect());
    this.scrollBy(from.x - to.x, from.y - to.y);
  }

  /** Turns a point on screen into a point of the layout, which is neither zoomed nor mirrored. */
  toLayout(point: Point): Point {
    const rect = this.surface.getBoundingClientRect();
    const scale = rect.width / this.surface.offsetWidth || 1;
    const isMirrored = getComputedStyle(this.surface).direction === 'rtl';
    return {
      x: (isMirrored ? rect.right - point.x : point.x - rect.left) / scale,
      y: (point.y - rect.top) / scale,
    };
  }

  /** The part of the layout that is in view. It reaches past the chart where there is room. */
  visibleArea(): OrgChartRect {
    const { left, top, width } = this.scroller.getBoundingClientRect();
    // Bigger than 1 when the page scales the chart as a whole.
    const scale = width / this.scroller.offsetWidth || 1;
    const x = left + this.scroller.clientLeft * scale;
    const y = top + this.scroller.clientTop * scale;
    const a = this.toLayout({ x, y });
    const b = this.toLayout({
      x: x + this.scroller.clientWidth * scale,
      y: y + this.scroller.clientHeight * scale,
    });
    return { x: Math.min(a.x, b.x), y: a.y, width: Math.abs(b.x - a.x), height: b.y - a.y };
  }

  /** Scrolls a point of the layout to the middle. */
  centerOn(point: Point): void {
    const { x, y, width, height } = this.visibleArea();
    const zoom = this.scroller.clientWidth / width || 1;
    const isMirrored = getComputedStyle(this.surface).direction === 'rtl';
    this.scrollBy(
      (point.x - x - width / 2) * zoom * (isMirrored ? -1 : 1),
      (point.y - y - height / 2) * zoom,
    );
  }

  /** Scrolls one step when a point is near the edge of the view. Returns whether it moved. */
  scrollAtEdge(point: Point): boolean {
    const { scroller } = this;
    const rect = scroller.getBoundingClientRect();
    const { scrollLeft, scrollTop } = scroller;
    this.scrollBy(
      edgeSpeed(point.x, rect.left, rect.right),
      edgeSpeed(point.y, rect.top, rect.bottom),
    );
    return scroller.scrollLeft !== scrollLeft || scroller.scrollTop !== scrollTop;
  }

  /** Room there is for the chart. The height is `Infinity` when it grows with the content. */
  availableSize(): { width: number; height: number } {
    const canvas = this.surface.parentElement!.parentElement!;
    const { scrollLeft, scrollTop, offsetHeight } = this.scroller;
    const style = getComputedStyle(canvas);
    const paddingX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const paddingY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);

    // Without its content the element shows its own size. This never gets painted.
    canvas.style.display = 'none';
    const width = this.scroller.clientWidth;
    const height = this.scroller.clientHeight;
    const growsWithContent = this.scroller.offsetHeight < offsetHeight;
    canvas.style.display = '';
    this.scroller.scrollLeft = scrollLeft;
    this.scroller.scrollTop = scrollTop;

    return {
      width: Math.max(0, width - paddingX),
      height: growsWithContent ? Infinity : Math.max(0, height - paddingY),
    };
  }

  destroy(): void {
    this.listeners.abort();
    this.resizeObserver?.disconnect();
  }

  /** Pins the spot of the chart that is at `from` right now, and wants it at `target`. */
  private pinAt(from: Point, target = from): Pin {
    const rect = this.surface.getBoundingClientRect();
    // Fractions stay true at any zoom level.
    const x = (from.x - rect.left) / (rect.width || 1);
    const y = (from.y - rect.top) / (rect.height || 1);
    return {
      target,
      locate: () => {
        const current = this.surface.getBoundingClientRect();
        return { x: current.left + x * current.width, y: current.top + y * current.height };
      },
    };
  }

  private scrollBy(x: number, y: number): void {
    // Some browsers only scroll by whole pixels and cut off the rest, which would add up.
    this.scroller.scrollLeft = Math.round(this.scroller.scrollLeft + x);
    this.scroller.scrollTop = Math.round(this.scroller.scrollTop + y);
  }

  private onWheel(event: WheelEvent): void {
    // Browsers report a trackpad pinch as a wheel with the control key held.
    if (!event.ctrlKey && !event.metaKey && !this.options.wheelZoom()) {
      return;
    }
    event.preventDefault();
    const delta = event.deltaMode === 0 ? event.deltaY : event.deltaY * LINE_HEIGHT;
    const step = Math.max(-MAX_WHEEL_STEP, Math.min(MAX_WHEEL_STEP, delta));
    const pin = this.pinAt({ x: event.clientX, y: event.clientY });
    this.zoomAround(pin, this.options.zoom() * Math.exp(-step * WHEEL_SPEED));
  }

  /** Lets a mouse drag the background. Touch scrolls natively, with momentum. */
  private onPointerDown(event: PointerEvent): void {
    const isOnNode = (event.target as Element).closest('[data-node-id]') !== null;
    if (
      event.pointerType !== 'mouse' ||
      event.button !== 0 ||
      isOnNode ||
      this.isOnScrollbar(event)
    ) {
      return;
    }
    const { scroller } = this;
    const start = { x: event.clientX + scroller.scrollLeft, y: event.clientY + scroller.scrollTop };
    const drag = new AbortController();
    const signal = AbortSignal.any([drag.signal, this.listeners.signal]);
    const stop = () => {
      drag.abort();
      scroller.classList.remove('panning');
    };

    scroller.setPointerCapture(event.pointerId);
    scroller.classList.add('panning');
    scroller.addEventListener(
      'pointermove',
      (move) => {
        scroller.scrollLeft = start.x - move.clientX;
        scroller.scrollTop = start.y - move.clientY;
      },
      { signal },
    );
    scroller.addEventListener('lostpointercapture', stop, { signal });
  }

  private isOnScrollbar({ clientX, clientY }: PointerEvent): boolean {
    const { scroller } = this;
    const rect = scroller.getBoundingClientRect();
    const x = clientX - rect.left - scroller.clientLeft;
    const y = clientY - rect.top - scroller.clientTop;
    return x < 0 || y < 0 || x >= scroller.clientWidth || y >= scroller.clientHeight;
  }

  private onTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 2 || this.isPinching) {
      return;
    }
    event.preventDefault();
    this.isPinching = true;
    const start = measureTouches(event.touches);
    const pinch = new AbortController();
    const signal = AbortSignal.any([pinch.signal, this.listeners.signal]);
    const zoomTo = this.startPinch(start.middle);

    const onEnd = (end: TouchEvent) => {
      if (end.touches.length < 2) {
        this.isPinching = false;
        pinch.abort();
      }
    };
    this.scroller.addEventListener(
      'touchmove',
      (move) => {
        if (move.touches.length === 2) {
          move.preventDefault();
          const { middle, distance } = measureTouches(move.touches);
          zoomTo(distance / start.distance, middle);
        }
      },
      { signal, passive: false },
    );
    this.scroller.addEventListener('touchend', onEnd, { signal });
    this.scroller.addEventListener('touchcancel', onEnd, { signal });
  }

  private onGestureStart(event: GestureEvent): void {
    event.preventDefault();
    // Safari on touch screens sends these next to touch events, which are handled already.
    if (this.isPinching) {
      return;
    }
    const gesture = new AbortController();
    const signal = AbortSignal.any([gesture.signal, this.listeners.signal]);
    const zoomTo = this.startPinch({ x: event.clientX, y: event.clientY });
    this.scroller.addEventListener(
      'gesturechange',
      (change) => {
        change.preventDefault();
        const { scale, clientX, clientY } = change as GestureEvent;
        zoomTo(scale, { x: clientX, y: clientY });
      },
      { signal, passive: false },
    );
    this.scroller.addEventListener('gestureend', () => gesture.abort(), { signal });
  }

  /** Returns a function that zooms from here, and moves what was between the fingers along. */
  private startPinch(from: Point): (scale: number, middle: Point) => void {
    const startZoom = this.options.zoom();
    const { locate } = this.pinAt(from);
    return (scale, target) => {
      this.zoomAround({ locate, target }, startZoom * scale);
    };
  }

  private zoomAround(pin: Pin, zoom: number): void {
    this.pin = pin;
    this.options.setZoom(zoom);
    if (!this.options.isZoomPending()) {
      // The limit is reached, or fingers moved without changing their distance. Nothing will
      // render, so finish here. A pin left behind would pull the view back later.
      this.hold();
      this.release();
    }
  }
}

/** Faster the closer it gets to the edge, and zero away from it. */
function edgeSpeed(position: number, start: number, end: number): number {
  const beforeStart = Math.min(1, (start + EDGE_SIZE - position) / EDGE_SIZE);
  const afterEnd = Math.min(1, (position - end + EDGE_SIZE) / EDGE_SIZE);
  return beforeStart > 0
    ? -beforeStart * MAX_EDGE_SPEED
    : afterEnd > 0
      ? afterEnd * MAX_EDGE_SPEED
      : 0;
}

function centerOf(rect: DOMRect): Point {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function measureTouches([a, b]: TouchList): { middle: Point; distance: number } {
  return {
    middle: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
  };
}
