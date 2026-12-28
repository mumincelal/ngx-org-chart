import { HierarchyEntry } from './hierarchy';
import { OrgChartDirection, OrgChartRect } from './model';

export interface DropTarget {
  /** The card under the pointer, or next to it. */
  id: string;
  place: 'before' | 'inside' | 'after';
}

/** Share of a card, at each end, that means "next to it" and not "inside it". */
const EDGE = 0.25;

/**
 * Finds what a point of the chart means as a place to drop a node. The gaps between siblings
 * belong to the closest card, so dropping between two cards works without aiming.
 */
export function findDropTarget<T>(
  point: { x: number; y: number },
  visible: readonly HierarchyEntry<T>[],
  rects: ReadonlyMap<string, OrgChartRect>,
  options: { direction: OrgChartDirection; siblingGap: number },
): DropTarget | null {
  const vertical = options.direction === 'vertical';
  const main = vertical ? point.y : point.x;
  const cross = vertical ? point.x : point.y;
  const middleOf = (from: OrgChartRect, to: OrgChartRect) =>
    vertical ? (from.x + from.width + to.x) / 2 : (from.y + from.height + to.y) / 2;

  for (const { id, siblings, position } of visible) {
    const rect = rects.get(id)!;
    const previous = rects.get(siblings[position - 1]?.id);
    const next = rects.get(siblings[position + 1]?.id);
    const mainStart = vertical ? rect.y : rect.x;
    const mainSize = vertical ? rect.height : rect.width;
    const crossStart = vertical ? rect.x : rect.y;
    const crossSize = vertical ? rect.width : rect.height;
    if (
      main >= mainStart &&
      main <= mainStart + mainSize &&
      cross >= (previous ? middleOf(previous, rect) : crossStart - options.siblingGap / 2) &&
      cross <= (next ? middleOf(rect, next) : crossStart + crossSize + options.siblingGap / 2)
    ) {
      const share = (cross - crossStart) / crossSize;
      return { id, place: share < EDGE ? 'before' : share > 1 - EDGE ? 'after' : 'inside' };
    }
  }
  return null;
}

/** Where to draw the line that shows a drop between siblings, in chart coordinates. */
export function dropLine(
  rect: OrgChartRect,
  place: 'before' | 'after',
  options: { direction: OrgChartDirection; siblingGap: number },
): OrgChartRect {
  const thickness = 4;
  const offset = options.siblingGap / 2;
  if (options.direction === 'vertical') {
    const x = place === 'before' ? rect.x - offset : rect.x + rect.width + offset;
    return { x: x - thickness / 2, y: rect.y, width: thickness, height: rect.height };
  }
  const y = place === 'before' ? rect.y - offset : rect.y + rect.height + offset;
  return { x: rect.x, y: y - thickness / 2, width: rect.width, height: thickness };
}
