import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
} from '@angular/core';
import type { NgxOrgChart, OrgChartRect } from 'ngx-org-chart';

/**
 * A small overview of a chart that shows which part is in view. Drag or click it to go elsewhere.
 *
 * Hidden from assistive technology, because the chart itself can be reached and operated in full
 * without it.
 */
@Component({
  selector: 'ngx-org-chart-minimap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[attr.data-ngx-org-theme]': 'chart().theme()' },
  template: `
    <svg
      #svg
      [attr.viewBox]="'0 0 ' + (layout().width || 1) + ' ' + (layout().height || 1)"
      (pointerdown)="startDrag($event)"
      (pointermove)="drag($event)"
      (lostpointercapture)="grip = null"
    >
      <path class="nodes" [attr.d]="nodes()" />
      <path class="selected" [attr.d]="selected()" />
      @if (view(); as view) {
        <rect
          class="view"
          [attr.x]="view.x"
          [attr.y]="view.y"
          [attr.width]="view.width"
          [attr.height]="view.height"
        />
      }
    </svg>
  `,
  styleUrls: ['../src/lib/themes.css', './minimap.css'],
})
export class NgxOrgChartMinimap<T> {
  readonly chart = input.required<NgxOrgChart<T>>();

  protected readonly layout = computed(() => this.chart().layout());
  /** One path for all cards, because a big chart would need thousands of elements. */
  protected readonly nodes = computed(() => outline(this.layout().rects.values()));
  protected readonly selected = computed(() => {
    const { rects } = this.layout();
    const isSelectable = this.chart().selectionMode() !== 'none';
    return outline(
      isSelectable
        ? this.chart()
            .selectedIds()
            .flatMap((id) => rects.get(id) ?? [])
        : [],
    );
  });
  /** The part in view, cut off where it reaches past the chart. */
  protected readonly view = computed(() => {
    const area = this.chart().visibleArea();
    const { width, height } = this.layout();
    if (!area) {
      return null;
    }
    const x = clamp(area.x, 0, width);
    const y = clamp(area.y, 0, height);
    return {
      x,
      y,
      width: clamp(area.x + area.width, 0, width) - x,
      height: clamp(area.y + area.height, 0, height) - y,
    };
  });

  /** From the pointer to the middle of the view, while dragging. */
  protected grip: { x: number; y: number } | null = null;
  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');

  protected startDrag(event: PointerEvent): void {
    const area = this.chart().visibleArea();
    if (event.button !== 0 || !area) {
      return;
    }
    event.preventDefault();
    this.svg().nativeElement.setPointerCapture(event.pointerId);
    const { x, y } = this.toLayout(event);
    const isInView =
      x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
    // Grabbing the view keeps it under the pointer. Anywhere else, the view jumps there first.
    this.grip = isInView
      ? { x: area.x + area.width / 2 - x, y: area.y + area.height / 2 - y }
      : { x: 0, y: 0 };
    this.drag(event);
  }

  protected drag(event: PointerEvent): void {
    if (this.grip) {
      const { x, y } = this.toLayout(event);
      this.chart().centerOn({ x: x + this.grip.x, y: y + this.grip.y });
    }
  }

  /** The point of the chart that is drawn below the pointer. */
  private toLayout({ clientX, clientY }: PointerEvent): { x: number; y: number } {
    const svg = this.svg().nativeElement;
    const rect = svg.getBoundingClientRect();
    const { width, height } = this.layout();
    // The drawing keeps its proportions and sits in the middle of the element.
    const scale = Math.min(rect.width / width, rect.height / height) || 1;
    const x = (clientX - rect.left - rect.width / 2) / scale;
    const isMirrored = getComputedStyle(svg).direction === 'rtl';
    return {
      x: width / 2 + (isMirrored ? -x : x),
      y: height / 2 + (clientY - rect.top - rect.height / 2) / scale,
    };
  }
}

function outline(rects: Iterable<OrgChartRect>): string {
  return Array.from(
    rects,
    ({ x, y, width, height }) => `M${x} ${y}h${width}v${height}h${-width}z`,
  ).join('');
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
