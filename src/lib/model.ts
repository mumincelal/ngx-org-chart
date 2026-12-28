/** Fields the default card knows how to show. */
export interface OrgChartCardData {
  name?: string;
  title?: string;
  /** Image URL. Initials of `name` are shown when it is missing or fails to load. */
  image?: string;
}

/** One box in the chart. `T` is your own data, passed through to the card. */
export interface OrgChartNode<T = OrgChartCardData> {
  /** Unique across the whole chart. */
  id: string;
  data: T;
  children?: readonly OrgChartNode<T>[];
  /**
   * Set this on a node that has children which are not in `children` yet. The chart then asks
   * `loadChildren` for them when the node is expanded.
   */
  hasChildren?: boolean;
}

/** A place a node can be moved to. */
export interface OrgChartMove<T = OrgChartCardData> {
  node: OrgChartNode<T>;
  /** The new parent, or `null` to become a root. */
  parent: OrgChartNode<T> | null;
  /** Place among the new siblings, counted without the moved node. */
  index: number;
}

/** A move that has been asked for. It shows once the chart is given the new nodes. */
export interface OrgChartMoveEvent<T = OrgChartCardData> extends OrgChartMove<T> {
  previousParent: OrgChartNode<T> | null;
  previousIndex: number;
  /** All nodes, with the move applied. */
  nodes: OrgChartNode<T>[];
}

/** The way the chart grows from root to children. */
export type OrgChartDirection = 'vertical' | 'horizontal';

export type OrgChartSelectionMode = 'none' | 'single' | 'multiple';

export type OrgChartConnectorShape = 'elbow' | 'curve' | 'straight';

/** What is drawn where a connector meets the child. */
export type OrgChartConnectorMarker = 'none' | 'arrow' | 'dot';

/** The built-in looks. Each has colors for light and dark mode. */
export type OrgChartTheme =
  | 'default'
  | 'ocean'
  | 'forest'
  | 'sunset'
  | 'mono'
  | 'corporate'
  | 'executive'
  | 'paper'
  | 'glass'
  | 'wood'
  | 'marble'
  | 'metal'
  | 'leather';

/** Size in pixels. */
export interface OrgChartSize {
  width: number;
  height: number;
}

/**
 * A place in the chart, in pixels at its original size. `x` counts from the left, or from the
 * right where text runs from right to left.
 */
export interface OrgChartRect extends OrgChartSize {
  x: number;
  y: number;
}

/** Where every card on show is, and how big the whole chart is. */
export interface OrgChartLayout extends OrgChartSize {
  readonly rects: ReadonlyMap<string, OrgChartRect>;
}

/** Text the chart adds itself. Replace it to translate the chart. */
export interface OrgChartLabels {
  /** Accessible name of the whole chart. */
  chart: string;
  /** Prefix for the expand button; the card's own text follows it. */
  expand: string;
  /** Prefix for the collapse button; the card's own text follows it. */
  collapse: string;
  /** Accessible name of the group of zoom buttons. */
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  /** Prefix for the expand button after loading failed. */
  retry: string;
  loading: string;
  loadingFailed: string;
  /** Instructions shown while a node is being moved without dragging. */
  moving: (name: string) => string;
  moved: (name: string, parentName: string | null) => string;
  cannotMoveHere: string;
  moveCancelled: string;
  /** Button that ends moving a node. */
  cancel: string;
}

export const DEFAULT_LABELS: OrgChartLabels = {
  chart: 'Organization chart',
  expand: 'Expand',
  collapse: 'Collapse',
  zoom: 'Zoom',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit to screen',
  retry: 'Retry loading',
  loading: 'Loading',
  loadingFailed: 'Loading failed',
  moving: (name) =>
    `Moving ${name}. Go to the card to put it in, then press Enter or click. Escape cancels.`,
  moved: (name, parentName) =>
    parentName === null ? `Moved ${name}` : `Moved ${name} to ${parentName}`,
  cannotMoveHere: 'It cannot be moved here',
  moveCancelled: 'Move cancelled',
  cancel: 'Cancel',
};
