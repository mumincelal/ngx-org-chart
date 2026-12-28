import { OrgChartConnectorShape, OrgChartDirection, OrgChartRect } from './model';

const CORNER_RADIUS = 8;

export interface ConnectorOptions {
  direction: OrgChartDirection;
  shape: OrgChartConnectorShape;
  levelGap: number;
  /** Room left free in front of the child for a marker. */
  markerLength: number;
}

/** Builds the SVG path from the edge of a parent to the facing edge of its child. */
export function connectorPath(
  parent: OrgChartRect,
  child: OrgChartRect,
  options: ConnectorOptions,
): string {
  const vertical = options.direction === 'vertical';
  // As in the layout, `main` runs from parent to child and `cross` runs along the siblings.
  const point = (main: number, cross: number) =>
    vertical ? `${round(cross)} ${round(main)}` : `${round(main)} ${round(cross)}`;

  const fromMain = vertical ? parent.y + parent.height : parent.x + parent.width;
  const fromCross = vertical ? parent.x + parent.width / 2 : parent.y + parent.height / 2;
  const childMain = vertical ? child.y : child.x;
  const toCross = vertical ? child.x + child.width / 2 : child.y + child.height / 2;
  const toMain = childMain - options.markerLength;
  const start = `M ${point(fromMain, fromCross)}`;
  const crossDistance = toCross - fromCross;

  if (options.shape === 'straight') {
    const mainDistance = childMain - fromMain;
    const length = Math.hypot(mainDistance, crossDistance) || 1;
    const kept = Math.max(0, 1 - options.markerLength / length);
    return `${start} L ${point(fromMain + mainDistance * kept, fromCross + crossDistance * kept)}`;
  }

  if (Math.abs(crossDistance) < 0.5) {
    return `${start} L ${point(toMain, toCross)}`;
  }

  // Measured from the child, so siblings bend on one line even when their parent is short.
  const bend = childMain - options.levelGap / 2;

  if (options.shape === 'curve') {
    const curveStart = childMain - options.levelGap;
    return `${start} L ${point(curveStart, fromCross)} C ${point(bend, fromCross)} ${point(bend, toCross)} ${point(toMain, toCross)}`;
  }

  const radius = Math.max(
    0,
    Math.min(CORNER_RADIUS, Math.abs(crossDistance) / 2, bend - fromMain, toMain - bend),
  );
  const turn = Math.sign(crossDistance) * radius;
  return [
    start,
    `L ${point(bend - radius, fromCross)}`,
    `Q ${point(bend, fromCross)} ${point(bend, fromCross + turn)}`,
    `L ${point(bend, toCross - turn)}`,
    `Q ${point(bend, toCross)} ${point(bend + radius, toCross)}`,
    `L ${point(toMain, toCross)}`,
  ].join(' ');
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
