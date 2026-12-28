import { isInControl } from './card-controls';
import { Point, Viewport } from './viewport';

const MOUSE_THRESHOLD = 5;
/** A finger that moves further than this before the long press wants to scroll. */
const TOUCH_THRESHOLD = 10;
const LONG_PRESS = 400;

export interface NodeDragOptions {
  isEnabled: () => boolean;
  onStart: (nodeId: string) => void;
  /** Also called while the chart scrolls below a pointer that stands still. */
  onMove: (point: Point) => void;
  onEnd: (isDropped: boolean) => void;
}

/** Drags cards with a mouse or pen, or with a finger after a long press. */
export class NodeDrag {
  private readonly listeners = new AbortController();
  private session: AbortController | undefined;
  private isDragging = false;

  constructor(
    private readonly scroller: HTMLElement,
    /** Holds the copy of the card that follows the pointer. */
    private readonly layer: HTMLElement,
    private readonly viewport: Viewport,
    private readonly options: NodeDragOptions,
  ) {
    const { signal } = this.listeners;
    scroller.addEventListener('pointerdown', (event) => this.onPointerDown(event), { signal });
    const preventWhileDragging = (event: Event) => {
      if (this.isDragging) {
        event.preventDefault();
      }
    };
    // Has to be there before the touch starts, or the browser scrolls instead.
    scroller.addEventListener('touchmove', preventWhileDragging, { signal, passive: false });
    scroller.addEventListener('contextmenu', preventWhileDragging, { signal });
    // Browsers drag images by themselves, which would end this drag.
    scroller.addEventListener(
      'dragstart',
      (event) => {
        if (this.session) {
          event.preventDefault();
        }
      },
      { signal },
    );
  }

  destroy(): void {
    this.finish(false);
    this.listeners.abort();
  }

  private onPointerDown(event: PointerEvent): void {
    const target = event.target as Element;
    const node = target.closest<HTMLElement>('[data-node-id]');
    if (
      !node ||
      !event.isPrimary ||
      event.button !== 0 ||
      !this.options.isEnabled() ||
      isInControl(target, node)
    ) {
      return;
    }
    this.finish(false);
    const session = new AbortController();
    this.session = session;
    const { signal } = session;
    const isTouch = event.pointerType === 'touch';
    const start = pointOf(event);
    let point = start;
    let ghost: Ghost | undefined;

    const begin = () => {
      this.isDragging = true;
      ghost = new Ghost(node, this.layer, start);
      signal.addEventListener('abort', () => ghost?.remove());
      this.options.onStart(node.dataset['nodeId']!);
      update();
      scrollAtEdges();
    };
    const update = () => {
      ghost?.moveTo(point);
      this.options.onMove(point);
    };
    const scrollAtEdges = () => {
      if (!signal.aborted) {
        if (this.viewport.scrollAtEdge(point)) {
          this.options.onMove(point);
        }
        requestAnimationFrame(scrollAtEdges);
      }
    };

    if (isTouch) {
      const timer = setTimeout(begin, LONG_PRESS);
      signal.addEventListener('abort', () => clearTimeout(timer));
    }

    const page = this.scroller.ownerDocument;
    page.addEventListener(
      'pointermove',
      (move) => {
        if (move.pointerId !== event.pointerId) {
          return;
        }
        point = pointOf(move);
        if (this.isDragging) {
          update();
          return;
        }
        const distance = Math.hypot(point.x - start.x, point.y - start.y);
        if (isTouch && distance > TOUCH_THRESHOLD) {
          this.finish(false);
        } else if (!isTouch && distance > MOUSE_THRESHOLD) {
          begin();
        }
      },
      { signal },
    );
    page.addEventListener('pointerup', () => this.finish(true), { signal });
    page.addEventListener('pointercancel', () => this.finish(false), { signal });
    page.addEventListener(
      'keydown',
      (key) => {
        if (key.key === 'Escape' && this.isDragging) {
          key.preventDefault();
          key.stopPropagation();
          this.finish(false);
        }
      },
      { signal, capture: true },
    );
  }

  private finish(isDropped: boolean): void {
    const wasDragging = this.isDragging;
    this.isDragging = false;
    this.session?.abort();
    this.session = undefined;
    if (wasDragging) {
      this.ignoreNextClick();
      this.options.onEnd(isDropped);
    }
  }

  /** Letting go of the mouse also clicks, which would select the card below it. */
  private ignoreNextClick(): void {
    const ignore = new AbortController();
    this.scroller.addEventListener('click', (event) => event.stopPropagation(), {
      capture: true,
      signal: ignore.signal,
    });
    setTimeout(() => ignore.abort());
  }
}

/** A copy of a card that follows the pointer. */
class Ghost {
  private readonly element: HTMLElement;
  private readonly offset: Point;

  constructor(
    node: HTMLElement,
    private readonly layer: HTMLElement,
    start: Point,
  ) {
    const rect = node.getBoundingClientRect();
    const layerRect = layer.getBoundingClientRect();
    this.offset = {
      x: rect.left - layerRect.left - start.x,
      y: rect.top - layerRect.top - start.y,
    };
    this.element = node.cloneNode(true) as HTMLElement;
    // It must not be mistaken for the node itself.
    for (const { name } of Array.from(this.element.attributes)) {
      if (
        name.startsWith('aria-') ||
        ['role', 'tabindex', 'data-node-id', 'style'].includes(name)
      ) {
        this.element.removeAttribute(name);
      }
    }
    this.element.querySelectorAll('[id]').forEach((child) => child.removeAttribute('id'));
    this.element.querySelector(':scope > .toggle')?.remove();
    this.element.classList.add('ghost');
    this.element.style.width = `${node.offsetWidth}px`;
    this.element.style.scale = `${rect.width / node.offsetWidth}`;
    layer.append(this.element);
  }

  moveTo({ x, y }: Point): void {
    this.element.style.translate = `${x + this.offset.x}px ${y + this.offset.y}px`;
  }

  remove(): void {
    this.element.remove();
  }
}

function pointOf(event: PointerEvent): Point {
  return { x: event.clientX, y: event.clientY };
}
