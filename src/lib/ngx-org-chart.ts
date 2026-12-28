import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  ElementRef,
  ErrorHandler,
  inject,
  Injector,
  input,
  linkedSignal,
  model,
  numberAttribute,
  OnInit,
  output,
  Signal,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';

import { CardControls, focusedElement, isInControl } from './card-controls';
import { loadOnce, OrgChartChildrenLoader } from './children-loader';
import { connectorPath } from './connectors';
import { DefaultCard } from './default-card';
import { DropTarget, dropLine, findDropTarget } from './drop-target';
import {
  clampIndex,
  entryOf,
  insertNode,
  isWithin,
  removeNode,
  replaceNode,
  withChildren,
} from './edits';
import { buildHierarchy, Hierarchy, HierarchyEntry, visibleEntries } from './hierarchy';
import { computeLayout } from './layout';
import {
  DEFAULT_LABELS,
  OrgChartCardData,
  OrgChartConnectorMarker,
  OrgChartConnectorShape,
  OrgChartDirection,
  OrgChartLabels,
  OrgChartLayout,
  OrgChartMove,
  OrgChartMoveEvent,
  OrgChartNode,
  OrgChartRect,
  OrgChartSelectionMode,
  OrgChartSize,
  OrgChartTheme,
} from './model';
import { stepForKey, takeStep } from './navigation';
import { NgxOrgChartCard, OrgChartCardContext } from './ngx-org-chart-card';
import { NodeDrag } from './node-drag';
import { NodeHost } from './node-host';
import { matchNameAndTitle, OrgChartSearchMatcher } from './search';
import { Point, Viewport } from './viewport';

/** Size of the default card with a one-line title, in a typical font. */
const DEFAULT_CARD_SIZE: OrgChartSize = { width: 242, height: 66 };
const ZOOM_STEP = 1.25;
/** How long a card has to be dragged over a collapsed node before that expands. */
const EXPAND_DELAY = 700;
const MARKER_LENGTH = 8;

interface ChartItem<T> {
  entry: HierarchyEntry<T>;
  context: OrgChartCardContext<T>;
  isExpandable: boolean;
  grain: number;
  loading: LoadingState | undefined;
  toggleLabel: string;
  toggleSymbol: string;
}

type LoadingState = 'loading' | 'failed';

interface PendingFocus {
  id: string;
  scroll: 'center' | 'nearest' | 'none';
}

interface PlannedMove<T> {
  entry: HierarchyEntry<T>;
  parent: HierarchyEntry<T> | null;
  index: number;
}

let nextUid = 0;

@Component({
  selector: 'ngx-org-chart',
  imports: [DefaultCard, NgTemplateOutlet, NodeHost],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ngx-org-chart.html',
  styleUrls: ['./themes.css', './textures.css', './ngx-org-chart.css'],
  // Not data-theme, which CSS frameworks style for the whole page.
  host: { '[attr.data-ngx-org-theme]': 'theme()' },
})
export class NgxOrgChart<T = OrgChartCardData> implements OnInit {
  /** The roots of the chart, each with its nested children. */
  readonly nodes = input<readonly OrgChartNode<T>[]>([]);
  readonly direction = input<OrgChartDirection>('vertical');

  /** The look of the chart. Any `--ngx-org-*` property you set wins over it. */
  readonly theme = input<OrgChartTheme>('default');

  /** Whether readers can collapse and expand nodes. */
  readonly collapsible = input(true, { transform: booleanAttribute });
  readonly collapsedIds = model<readonly string[]>([]);

  readonly selectionMode = input<OrgChartSelectionMode>('single');
  readonly selectedIds = model<readonly string[]>([]);

  readonly connectorShape = input<OrgChartConnectorShape>('elbow');
  readonly connectorMarker = input<OrgChartConnectorMarker>('none');

  /** Pixels between neighbouring cards. */
  readonly siblingGap = input(24, { transform: numberAttribute });
  /** Pixels between one level and the next. */
  readonly levelGap = input(56, { transform: numberAttribute });

  /**
   * Expected size of a card, used until the real one is known. The server cannot measure cards,
   * so a good value keeps server-rendered charts from shifting once they load.
   */
  readonly cardSize = input<OrgChartSize>(DEFAULT_CARD_SIZE);

  /** 1 is the original size. */
  readonly zoom = model(1);
  readonly minZoom = input(0.1, { transform: numberAttribute });
  readonly maxZoom = input(2, { transform: numberAttribute });
  /** Zooms with the wheel alone. By default that scrolls, and zooming needs Ctrl or Cmd. */
  readonly wheelZoom = input(false, { transform: booleanAttribute });
  /** Shows buttons to zoom in, zoom out and fit the chart to the screen. */
  readonly zoomControls = input(false, { transform: booleanAttribute });

  /** Lets readers move nodes by dragging, or with the keyboard. */
  readonly movable = input(false, { transform: booleanAttribute });
  /** Blocks moves that make no sense for your data. Moving below itself is never possible. */
  readonly canDrop = input<(move: OrgChartMove<T>) => boolean>(() => true);
  /** Loads the children of nodes marked with `hasChildren` when they are expanded. */
  readonly loadChildren = input<OrgChartChildrenLoader<T>>();

  /** Decides what `search` finds. Looks at name and title by default. */
  readonly searchWith = input<OrgChartSearchMatcher<T>>(matchNameAndTitle);

  /** Replaces the built-in English text, for example to translate it. */
  readonly labels = input<Partial<OrgChartLabels>>({});

  /**
   * Emits all nodes with a change applied. The chart shows the change once it gets them back,
   * which `[(nodes)]` does by itself.
   */
  readonly nodesChange = output<OrgChartNode<T>[]>();
  /** Emits after `nodesChange` when a node is moved. */
  readonly nodeMove = output<OrgChartMoveEvent<T>>();
  /** Emits when a card is clicked, or activated with Enter. */
  readonly nodeClick = output<OrgChartNode<T>>();

  /** The element of the chart. */
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly uid = `ngx-org-chart-${nextUid++}`;
  protected readonly cardTemplate = contentChild<NgxOrgChartCard<T>>(NgxOrgChartCard);
  protected readonly text = computed(() => ({ ...DEFAULT_LABELS, ...this.labels() }));

  private readonly hierarchy = computed(() => buildHierarchy(this.nodes()));
  private readonly collapsed = computed(() => new Set(this.collapsedIds()));
  private readonly selected = computed(() => new Set(this.selectedIds()));
  private readonly visible = computed(() => visibleEntries(this.hierarchy(), this.collapsed()));
  private readonly visibleIds = computed(() => new Set(this.visible().map(({ id }) => id)));

  private readonly loading = signal<ReadonlyMap<string, LoadingState>>(new Map());
  private readonly runningLoads = new Map<string, () => void>();

  private readonly sizes = signal<ReadonlyMap<string, OrgChartSize>>(new Map());
  /** Whether every visible card has been measured, or never will be, as in jsdom tests. */
  private readonly isSettled = computed(
    () =>
      typeof ResizeObserver === 'undefined' ||
      this.visible().every(({ id }) => this.sizes().has(id)),
  );

  /** Where every card on show is. */
  readonly layout: Signal<OrgChartLayout> = computed(() => {
    const sizes = this.sizes();
    const cardSize = this.cardSize();
    return computeLayout(this.visible(), {
      direction: this.direction(),
      siblingGap: this.siblingGap(),
      levelGap: this.levelGap(),
      sizeOf: (id) => sizes.get(id) ?? cardSize,
    });
  });

  protected readonly connectors = computed(() => {
    const { rects } = this.layout();
    const options = {
      direction: this.direction(),
      shape: this.connectorShape(),
      levelGap: this.levelGap(),
      markerLength: this.connectorMarker() === 'none' ? 0 : MARKER_LENGTH,
    };
    return this.visible().flatMap(({ id, parent }) =>
      parent ? [{ id, path: connectorPath(rects.get(parent.id)!, rects.get(id)!, options) }] : [],
    );
  });

  protected readonly markerUrl = computed(() => {
    const marker = this.connectorMarker();
    return marker === 'none' ? null : `url(#${this.uid}-${marker})`;
  });

  protected readonly items = computed<ChartItem<T>[]>(() => {
    const selected = this.selectionMode() === 'none' ? new Set<string>() : this.selected();
    const text = this.text();
    return this.visible().map((entry) => {
      const { id, node, level, children } = entry;
      const collapsed = this.isCollapsed(entry);
      const loading = this.loading().get(id);
      return {
        entry,
        isExpandable: this.isExpandable(entry),
        grain: grainOf(id),
        loading,
        toggleLabel:
          loading === 'loading'
            ? text.loading
            : loading === 'failed'
              ? text.retry
              : collapsed
                ? text.expand
                : text.collapse,
        toggleSymbol: loading === 'failed' ? '↻' : !collapsed ? '−' : `+${children.length || ''}`,
        context: {
          $implicit: node,
          level,
          selected: selected.has(id),
          collapsed,
          toggle: () => this.toggle(entry),
          add: (child, index) => this.addNode(child, id, index),
          update: (data) => this.updateNode(id, data),
          remove: () => this.removeNode(id),
          move: () => this.startMove(id),
        },
      };
    });
  });

  /** The node that last had focus. When it disappears, its closest visible ancestor takes over. */
  private readonly activeId = linkedSignal<
    { hierarchy: Hierarchy<T>; visibleIds: ReadonlySet<string> },
    string | null
  >({
    source: () => ({ hierarchy: this.hierarchy(), visibleIds: this.visibleIds() }),
    computation: ({ hierarchy, visibleIds }, previous) => {
      if (!previous?.value) {
        return null;
      }
      const id = previous.value;
      const entry = hierarchy.byId.get(id) ?? previous.source.hierarchy.byId.get(id);
      for (let current = entry ?? null; current; current = current.parent) {
        if (visibleIds.has(current.id)) {
          return current.id;
        }
      }
      return null;
    },
  });

  /** The one node that Tab reaches. */
  protected readonly tabStop = computed(
    () =>
      this.activeId() ??
      this.selectedIds().find((id) => this.visibleIds().has(id)) ??
      this.visible().at(0)?.id ??
      null,
  );

  /** The node being moved: dragged, or waiting for the reader to choose a card. */
  private readonly move = signal<{ id: string; mode: 'drag' | 'choose' } | null>(null);
  private readonly movingEntry = computed(() => {
    const move = this.move();
    return move ? (this.hierarchy().byId.get(move.id) ?? null) : null;
  });
  protected readonly isChoosingPlace = computed(
    () => this.movingEntry() !== null && this.move()?.mode === 'choose',
  );
  protected readonly movingIds = computed(() => {
    const moving = this.movingEntry();
    return new Set(
      moving ? this.visible().flatMap((entry) => (isWithin(entry, moving) ? [entry.id] : [])) : [],
    );
  });
  private readonly dragTarget = signal<DropTarget | null>(null, {
    equal: (a, b) => a?.id === b?.id && a?.place === b?.place,
  });
  /** Where the node would go right now. Only set when it is allowed to go there. */
  protected readonly dropPlace = computed<DropTarget | null>(() => {
    if (!this.isChoosingPlace()) {
      return this.dragTarget();
    }
    const id = this.tabStop();
    const target: DropTarget | null = id === null ? null : { id, place: 'inside' };
    return target && this.planMove(target) ? target : null;
  });
  protected readonly dropLine = computed(() => {
    const target = this.dropPlace();
    const rect = target && this.layout().rects.get(target.id);
    return target && rect && target.place !== 'inside'
      ? dropLine(rect, target.place, { direction: this.direction(), siblingGap: this.siblingGap() })
      : null;
  });
  /** Announced by screen readers, and shown while choosing where to move a node. */
  protected readonly status = signal('');

  private readonly allowedZoom = computed(() => this.clampZoom(this.zoom()));
  /** The zoom level on screen. It follows once the current view has been pinned. */
  protected readonly appliedZoom = signal(1);

  private readonly area = signal<OrgChartRect | null>(null, {
    equal: (a, b) =>
      a?.x === b?.x && a?.y === b?.y && a?.width === b?.width && a?.height === b?.height,
  });
  /**
   * The part of the layout that is in view. It is bigger than the chart where there is room to
   * spare, and `null` on the server or without nodes.
   */
  readonly visibleArea = this.area.asReadonly();

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly surface = viewChild<ElementRef<HTMLElement>>('surface');
  private readonly dragLayer = viewChild<ElementRef<HTMLElement>>('dragLayer');
  private readonly hosts = viewChildren(NodeHost);
  private readonly injector = inject(Injector);
  private readonly errorHandler = inject(ErrorHandler);

  private resizeObserver: ResizeObserver | undefined;
  private readonly observed = new Map<Element, NodeHost>();
  private controls: CardControls | undefined;
  private viewport: Viewport | undefined;
  private hasFocus = false;
  private focusChanges = 0;
  /**
   * Nodes that were emitted but not rendered yet. Further changes in the same turn build on
   * them, so that none gets lost.
   */
  private draft: Hierarchy<T> | null = null;
  private expandTimer: { id: string; timer: ReturnType<typeof setTimeout> } | undefined;
  /** Requests that wait until every card has its final place. */
  private readonly pendingFocus = signal<PendingFocus | null>(null);
  private readonly pendingFit = signal(false);

  constructor() {
    // None of these run on the server, where there is nothing to measure or focus.
    afterRenderEffect((onCleanup) => {
      const scroller = this.scroller()?.nativeElement;
      const surface = this.surface()?.nativeElement;
      if (scroller && surface) {
        const controls = new CardControls(surface);
        const viewport = new Viewport(scroller, surface, {
          zoom: () => this.allowedZoom(),
          setZoom: (zoom) => this.setZoom(zoom),
          isZoomPending: () => this.allowedZoom() !== this.appliedZoom(),
          wheelZoom: () => this.wheelZoom(),
          onViewChange: () => this.area.set(viewport.visibleArea()),
        });
        this.controls = controls;
        this.viewport = viewport;
        onCleanup(() => {
          controls.destroy();
          viewport.destroy();
        });
      } else {
        this.area.set(null);
      }
    });
    afterRenderEffect((onCleanup) => {
      const scroller = this.scroller()?.nativeElement;
      const layer = this.dragLayer()?.nativeElement;
      if (scroller && layer && this.surface() && this.viewport) {
        const drag = new NodeDrag(scroller, layer, this.viewport, {
          isEnabled: () => this.movable(),
          onStart: (id) => this.move.set({ id, mode: 'drag' }),
          onMove: (point) => this.onDragMove(point),
          onEnd: (isDropped) => this.onDragEnd(isDropped),
        });
        onCleanup(() => drag.destroy());
      }
    });
    afterRenderEffect({ read: () => this.measureNewHosts(this.hosts()) });
    afterRenderEffect({
      mixedReadWrite: () => {
        const zoom = this.allowedZoom();
        const isZoomApplied = zoom === this.appliedZoom();
        const isSettled = this.isSettled();
        const pendingFocus = this.pendingFocus();
        const pendingFit = this.pendingFit();
        this.tabStop();
        this.layout();
        untracked(() => {
          if (!isZoomApplied) {
            this.viewport?.pinCenterByDefault();
            this.appliedZoom.set(zoom);
            return;
          }
          this.viewport?.hold();
          if (!isSettled) {
            return;
          }
          this.viewport?.release();
          if (pendingFit) {
            this.pendingFit.set(false);
            this.fitNow();
          }
          if (pendingFocus) {
            this.pendingFocus.set(null);
            this.focusElement(pendingFocus);
          } else {
            this.keepFocus();
          }
          if (this.surface()) {
            this.area.set(this.viewport?.visibleArea() ?? null);
          }
        });
      },
    });
    inject(DestroyRef).onDestroy(() => {
      this.resizeObserver?.disconnect();
      this.runningLoads.forEach((cancel) => cancel());
      clearTimeout(this.expandTimer?.timer);
    });
  }

  ngOnInit(): void {
    this.appliedZoom.set(this.allowedZoom());
  }

  zoomIn(): void {
    this.setZoom(this.allowedZoom() * ZOOM_STEP);
  }

  zoomOut(): void {
    this.setZoom(this.allowedZoom() / ZOOM_STEP);
  }

  /** Shrinks the chart until all of it is visible. It never grows beyond its original size. */
  fit(): void {
    this.pendingFit.set(true);
  }

  /** Scrolls a point of the `layout` to the middle, as far as the chart can scroll. */
  centerOn(point: { x: number; y: number }): void {
    this.viewport?.centerOn(point);
  }

  /** Returns matching nodes in reading order, including ones hidden below a collapsed node. */
  search(text: string): OrgChartNode<T>[] {
    if (text.trim() === '') {
      return [];
    }
    const matches = this.searchWith();
    return [...this.hierarchy().byId.values()]
      .map((entry) => entry.node)
      .filter((node) => matches(node, text));
  }

  /**
   * Moves focus to a node and scrolls it to the middle, expanding what hides it.
   * Returns `false` when there is no such node.
   */
  focusNode(id: string): boolean {
    const entry = this.latest().byId.get(id);
    if (!entry) {
      return false;
    }
    const ancestorIds = new Set<string>();
    for (let ancestor = entry.parent; ancestor; ancestor = ancestor.parent) {
      ancestorIds.add(ancestor.id);
    }
    if (this.collapsedIds().some((collapsedId) => ancestorIds.has(collapsedId))) {
      this.collapsedIds.update((ids) => ids.filter((other) => !ancestorIds.has(other)));
    }
    this.pendingFocus.set({ id, scroll: 'center' });
    return true;
  }

  /** Adds a node below a parent, or as a root when `parentId` is `null`. Last by default. */
  addNode(node: OrgChartNode<T>, parentId: string | null, index?: number): void {
    this.assertLoaded(parentId);
    this.emitNodes(insertNode(this.latest(), node, parentId, index));
  }

  /** Replaces the data of a node. */
  updateNode(id: string, data: T): void {
    this.emitNodes(replaceNode(this.latest(), id, (node) => ({ ...node, data })));
  }

  /** Removes a node and everything below it. */
  removeNode(id: string): void {
    this.emitNodes(removeNode(this.latest(), id));
  }

  /**
   * Moves a node and everything below it to another parent, or makes it a root when `parentId`
   * is `null`. The index is counted without the moved node. Last by default.
   */
  moveNode(id: string, parentId: string | null, index = Infinity): void {
    const hierarchy = this.latest();
    const entry = entryOf(hierarchy, id);
    const parent = parentId === null ? null : entryOf(hierarchy, parentId);
    if (isWithin(parent, entry)) {
      throw new Error(`ngx-org-chart: node "${id}" cannot be moved into itself.`);
    }
    this.assertLoaded(parentId);
    this.applyMove({ entry, parent, index });
  }

  /** Lets the reader choose a new parent for a node with a click or the keyboard. */
  startMove(id: string): void {
    const entry = entryOf(this.latest(), id);
    this.move.set({ id, mode: 'choose' });
    this.status.set(this.text().moving(nameOf(entry.node)));
    this.pendingFocus.set({ id, scroll: 'nearest' });
  }

  /** Ends a move that is waiting for the reader to choose. */
  cancelMove(): void {
    const move = this.move();
    if (move) {
      this.move.set(null);
      this.status.set(this.text().moveCancelled);
      this.pendingFocus.set({ id: move.id, scroll: 'nearest' });
    }
  }

  /** Expands every node whose children are known. It does not load any. */
  expandAll(): void {
    this.collapsedIds.set([]);
  }

  /** Collapses every node that has children, leaving only the roots visible. */
  collapseAll(): void {
    this.collapsedIds.set(
      [...this.hierarchy().byId.values()]
        .filter((entry) => entry.children.length > 0)
        .map((entry) => entry.id),
    );
  }

  protected onClick(event: Event, entry: HierarchyEntry<T>): void {
    if (isInControl(event.target as Element, event.currentTarget as Element)) {
      return;
    }
    if (!this.isChoosingPlace()) {
      this.activate(entry);
    } else if (entry.id === this.movingEntry()?.id) {
      this.cancelMove();
    } else {
      this.choosePlace(entry);
    }
  }

  protected onToggleClick(entry: HierarchyEntry<T>): void {
    this.toggle(entry);
    // Arrow keys work on the node, so do not leave focus on the button.
    this.elementOf(entry.id)?.focus();
  }

  protected onKeydown(event: KeyboardEvent, entry: HierarchyEntry<T>): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.target !== event.currentTarget) {
      // Focus is inside the card, where keys belong to its own controls.
      if (event.key === 'Escape') {
        event.preventDefault();
        this.elementOf(entry.id)?.focus();
      }
      return;
    }
    if (this.handleNodeKey(event, entry)) {
      event.preventDefault();
    }
  }

  protected onFocusIn(event: FocusEvent): void {
    const target = event.target as Element;
    // Focus that moved on in the meantime must not be pulled back by an older request.
    this.pendingFocus.set(null);
    this.hasFocus = true;
    this.focusChanges++;
    this.controls?.updateEntered(target);
    const id = this.nodeIdOf(target);
    if (id !== null) {
      this.activeId.set(id);
    }
    const moving = this.movingEntry();
    if (moving && this.isChoosingPlace()) {
      // Brings the instructions back after a card that was not possible.
      this.status.set(this.text().moving(nameOf(moving.node)));
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    if (this.surface()?.nativeElement.contains(event.relatedTarget as Element | null)) {
      return;
    }
    this.controls?.updateEntered(null);
    // Browsers may also report this when a node is removed, or moved to another place in the
    // document. That happens while Angular renders, and `keepFocus` runs right after, before this.
    const change = ++this.focusChanges;
    queueMicrotask(() => {
      if (change === this.focusChanges) {
        this.hasFocus = false;
      }
    });
  }

  private handleNodeKey(event: KeyboardEvent, entry: HierarchyEntry<T>): boolean {
    const { key } = event;
    const node = event.currentTarget as HTMLElement;
    const isCollapsed = this.isCollapsed(entry);
    const isChoosing = this.isChoosingPlace();
    switch (key) {
      case 'Escape':
        if (isChoosing) {
          this.cancelMove();
        }
        return isChoosing;
      case 'Enter':
        if (isChoosing) {
          this.choosePlace(entry);
        } else if (!this.controls?.focusFirst(node)) {
          this.activate(entry);
        }
        return true;
      case ' ':
        this.toggleSelected(entry.id);
        return true;
      case '+':
      case '=':
        if (isCollapsed) {
          this.toggle(entry);
        }
        return true;
      case '-':
        if (!isCollapsed) {
          this.toggle(entry);
        }
        return true;
    }

    if (this.movable() && !isChoosing && isLetterM(event)) {
      this.startMove(entry.id);
      return true;
    }

    const step = stepForKey(key, this.direction(), getComputedStyle(node).direction === 'rtl');
    if (!step) {
      return false;
    }
    if (
      event.shiftKey &&
      this.movable() &&
      !isChoosing &&
      (step === 'previous' || step === 'next')
    ) {
      this.moveAmongSiblings(entry, step === 'next' ? 1 : -1);
      return true;
    }
    if (step === 'child' && isCollapsed) {
      this.toggle(entry);
      return true;
    }
    const target = takeStep(entry, step, this.visible());
    if (target) {
      this.elementOf(target.id)?.focus();
    }
    return true;
  }

  private activate(entry: HierarchyEntry<T>): void {
    if (this.selectionMode() === 'multiple') {
      this.toggleSelected(entry.id);
    } else if (this.selectionMode() === 'single') {
      this.selectedIds.set([entry.id]);
    }
    this.nodeClick.emit(entry.node);
  }

  private toggleSelected(id: string): void {
    const mode = this.selectionMode();
    if (mode === 'none') {
      return;
    }
    if (this.selected().has(id)) {
      this.selectedIds.update((ids) => ids.filter((selectedId) => selectedId !== id));
    } else {
      this.selectedIds.update((ids) => (mode === 'multiple' ? [...ids, id] : [id]));
    }
  }

  private toggle(entry: HierarchyEntry<T>): void {
    if (!this.collapsible() || !this.isExpandable(entry)) {
      return;
    }
    if (this.isUnloaded(entry)) {
      this.load(entry);
      return;
    }
    // The toggled node stays under the pointer while the chart moves around it.
    this.viewport?.pinElement(() => this.elementOf(entry.id));
    this.collapsedIds.update((ids) =>
      ids.includes(entry.id) ? ids.filter((id) => id !== entry.id) : [...ids, entry.id],
    );
  }

  private elementOf(id: string): HTMLElement | undefined {
    return this.hosts().find((host) => host.id() === id)?.element;
  }

  private focusElement({ id, scroll }: PendingFocus): void {
    const element = this.elementOf(id);
    if (element) {
      element.focus({ preventScroll: scroll !== 'nearest' });
      if (scroll === 'center') {
        this.viewport?.center(element);
      }
    }
  }

  private isUnloaded({ node }: HierarchyEntry<T>): boolean {
    return !!node.hasChildren && !node.children?.length && this.loadChildren() !== undefined;
  }

  private isExpandable(entry: HierarchyEntry<T>): boolean {
    return entry.children.length > 0 || this.isUnloaded(entry);
  }

  private isCollapsed(entry: HierarchyEntry<T>): boolean {
    return this.isUnloaded(entry) || (entry.children.length > 0 && this.collapsed().has(entry.id));
  }

  private latest(): Hierarchy<T> {
    return this.draft ?? this.hierarchy();
  }

  private assertLoaded(parentId: string | null): void {
    if (parentId !== null && this.isUnloaded(entryOf(this.latest(), parentId))) {
      throw new Error(
        `ngx-org-chart: expand node "${parentId}" first. Its children are not loaded.`,
      );
    }
  }

  /** Emits changed nodes. Keeps one node in place on screen if the change is accepted. */
  private emitNodes(nodes: OrgChartNode<T>[], pinnedId?: string): void {
    // Also finds duplicate ids now, where the mistake was made, and not on the next render.
    this.draft = buildHierarchy(nodes);
    const before = this.nodes();
    if (pinnedId !== undefined) {
      this.viewport?.pinElement(() => this.elementOf(pinnedId));
    }
    this.nodesChange.emit(nodes);
    afterNextRender(
      () => {
        this.draft = null;
        if (this.nodes() === before) {
          this.viewport?.release();
        }
      },
      { injector: this.injector },
    );
  }

  private load(entry: HierarchyEntry<T>): void {
    const { id, node } = entry;
    const loadChildren = this.loadChildren();
    if (!loadChildren || this.runningLoads.has(id)) {
      return;
    }
    const finish = (state: LoadingState | null) => {
      this.runningLoads.delete(id);
      this.setLoading(id, state);
      this.status.set(state === 'failed' ? this.text().loadingFailed : '');
    };
    const fail = (error: unknown) => {
      finish('failed');
      this.errorHandler.handleError(error);
    };

    this.setLoading(id, 'loading');
    this.status.set(this.text().loading);
    // Registered first, because an observable may answer before `loadOnce` returns.
    this.runningLoads.set(id, () => undefined);
    const cancel = loadOnce(
      () => loadChildren(node),
      (children) => {
        const hierarchy = this.latest();
        try {
          if (hierarchy.byId.has(id)) {
            this.emitNodes(
              replaceNode(hierarchy, id, (current) => withChildren(current, children)),
              id,
            );
            this.expand(id);
          }
          finish(null);
        } catch (error) {
          fail(error);
        }
      },
      fail,
    );
    if (this.runningLoads.has(id)) {
      this.runningLoads.set(id, cancel);
    }
  }

  private setLoading(id: string, state: LoadingState | null): void {
    this.loading.update((states) => {
      const next = new Map(states);
      if (state) {
        next.set(id, state);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  private expand(id: string): void {
    if (this.collapsedIds().includes(id)) {
      this.collapsedIds.update((ids) => ids.filter((other) => other !== id));
    }
  }

  /** Works out what dropping the moving node there means, or `null` if it is not possible. */
  private planMove({ id, place }: DropTarget): PlannedMove<T> | null {
    const entry = this.movingEntry();
    const target = this.hierarchy().byId.get(id);
    if (!entry || !target) {
      return null;
    }
    if (place === 'inside') {
      const isParentAlready = entry.parent === target;
      const index = target.children.length - (isParentAlready ? 1 : 0);
      return this.checkMove({ entry, parent: target, index });
    }
    const index = target.position + (place === 'after' ? 1 : 0);
    const isEarlierSibling = entry.parent === target.parent && entry.position < index;
    return this.checkMove({
      entry,
      parent: target.parent,
      index: isEarlierSibling ? index - 1 : index,
    });
  }

  private checkMove(move: PlannedMove<T>): PlannedMove<T> | null {
    const { entry, parent, index } = move;
    const isSamePlace = entry.parent === parent && entry.position === index;
    const isPossible =
      !isSamePlace && !isWithin(parent, entry) && !(parent && this.isUnloaded(parent));
    return isPossible && this.canDrop()({ node: entry.node, parent: parent?.node ?? null, index })
      ? move
      : null;
  }

  /** Moves a node, keeping `pinnedId` in place on screen. */
  private applyMove({ entry, parent, index }: PlannedMove<T>, pinnedId?: string): void {
    const { id, node } = entry;
    const parentId = parent?.id ?? null;
    const remaining = buildHierarchy(removeNode(this.latest(), id));
    const siblingCount = (
      parentId === null ? remaining.roots : entryOf(remaining, parentId).children
    ).length;
    const newIndex = clampIndex(index, siblingCount);
    const nodes = insertNode(remaining, node, parentId, newIndex);
    this.emitNodes(nodes, pinnedId);
    this.nodeMove.emit({
      node,
      parent: parent?.node ?? null,
      index: newIndex,
      previousParent: entry.parent?.node ?? null,
      previousIndex: entry.position,
      nodes,
    });
  }

  /** Carries out a move the reader asked for, or says that it is not possible. */
  private finishMove(
    move: PlannedMove<T> | null,
    scroll: PendingFocus['scroll'],
    pinnedId?: string,
  ) {
    if (!move) {
      this.status.set(this.text().cannotMoveHere);
      return;
    }
    const { entry, parent } = move;
    this.move.set(null);
    if (parent) {
      this.expand(parent.id);
    }
    this.applyMove(move, pinnedId);
    this.status.set(this.text().moved(nameOf(entry.node), parent && nameOf(parent.node)));
    this.pendingFocus.set({ id: entry.id, scroll });
  }

  private choosePlace(entry: HierarchyEntry<T>): void {
    this.finishMove(this.planMove({ id: entry.id, place: 'inside' }), 'nearest', entry.id);
  }

  private moveAmongSiblings(entry: HierarchyEntry<T>, distance: 1 | -1): void {
    const index = entry.position + distance;
    const isPossible = index >= 0 && index < entry.siblings.length;
    this.finishMove(
      isPossible ? this.checkMove({ entry, parent: entry.parent, index }) : null,
      'nearest',
    );
  }

  private onDragMove(point: Point): void {
    const moving = this.movingEntry();
    const viewport = this.viewport;
    if (!moving || !viewport) {
      return;
    }
    const found = findDropTarget(viewport.toLayout(point), this.visible(), this.layout().rects, {
      direction: this.direction(),
      siblingGap: this.siblingGap(),
    });
    const over = found && this.hierarchy().byId.get(found.id);
    // Dropping next to a root would make another root, which is too easy to do by accident.
    const target: DropTarget | null =
      found && over?.parent === null && moving.parent !== null
        ? { id: found.id, place: 'inside' }
        : found;
    this.dragTarget.set(target && this.planMove(target) ? target : null);
    this.expandAfterDelay(
      over && target?.place === 'inside' && this.isCollapsed(over) && !isWithin(over, moving)
        ? over
        : null,
    );
  }

  /** Expands a node that a card is held over, so that it can be dropped further down. */
  private expandAfterDelay(entry: HierarchyEntry<T> | null): void {
    if (this.expandTimer?.id === entry?.id) {
      return;
    }
    clearTimeout(this.expandTimer?.timer);
    this.expandTimer = entry
      ? { id: entry.id, timer: setTimeout(() => this.toggle(entry), EXPAND_DELAY) }
      : undefined;
  }

  private onDragEnd(isDropped: boolean): void {
    const target = this.dragTarget();
    const move = isDropped && target ? this.planMove(target) : null;
    this.expandAfterDelay(null);
    this.dragTarget.set(null);
    if (move) {
      this.finishMove(move, 'none', target?.id);
    } else {
      this.move.set(null);
      this.status.set(this.text().moveCancelled);
    }
  }

  private clampZoom(zoom: number): number {
    const known = Number.isFinite(zoom) ? zoom : 1;
    return Math.max(this.minZoom(), Math.min(this.maxZoom(), known));
  }

  private setZoom(zoom: number): void {
    this.zoom.set(this.clampZoom(Number(zoom.toFixed(4))));
  }

  private fitNow(): void {
    const available = this.viewport?.availableSize();
    // A chart in a hidden tab has no room at all, which says nothing about how it should look.
    if (available && available.width > 0 && available.height > 0) {
      const { width, height } = this.layout();
      const zoom = Math.min(1, available.width / width, available.height / height);
      // Rounded down, because a chart that is a fraction too big gets scrollbars.
      this.setZoom(Math.floor(zoom * 1000) / 1000);
    }
  }

  private nodeIdOf(element: Element): string | null {
    return element.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null;
  }

  /** Measures cards that were just added, then watches them for later changes. */
  private measureNewHosts(hosts: readonly NodeHost[]): void {
    untracked(() => {
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      this.resizeObserver ??= new ResizeObserver((entries) =>
        this.updateSizes(
          entries.flatMap(({ target, borderBoxSize: [box] }) => {
            const host = this.observed.get(target);
            return host
              ? [{ id: host.id(), size: { width: box.inlineSize, height: box.blockSize } }]
              : [];
          }),
        ),
      );

      const current = new Set<Element>(hosts.map((host) => host.element));
      for (const element of this.observed.keys()) {
        if (!current.has(element)) {
          this.resizeObserver.unobserve(element);
          this.observed.delete(element);
        }
      }

      const added = hosts.filter((host) => !this.observed.has(host.element));
      // Measuring here, not in the observer, corrects positions before anything is painted.
      const measured = added.map((host) => ({
        id: host.id(),
        size: { width: host.element.offsetWidth, height: host.element.offsetHeight },
      }));
      for (const host of added) {
        this.observed.set(host.element, host);
        this.resizeObserver.observe(host.element);
      }
      this.updateSizes(measured);
    });
  }

  private updateSizes(measured: readonly { id: string; size: OrgChartSize }[]): void {
    const sizes = this.sizes();
    const changed = measured.filter(({ id, size }) => {
      const known = sizes.get(id);
      return (
        // A chart in a hidden tab measures as zero. Keep what is known until it is shown.
        size.width > 0 &&
        size.height > 0 &&
        // Element offsets are rounded and observed sizes are not, so ignore the difference.
        (!known ||
          Math.abs(known.width - size.width) >= 1 ||
          Math.abs(known.height - size.height) >= 1)
      );
    });
    if (changed.length > 0) {
      this.sizes.set(new Map([...sizes, ...changed.map(({ id, size }) => [id, size] as const)]));
    }
  }

  private keepFocus(): void {
    const surface = this.surface()?.nativeElement;
    const id = this.tabStop();
    if (this.hasFocus && id !== null && surface && !surface.contains(focusedElement(surface))) {
      this.elementOf(id)?.focus();
    }
  }
}

/** What to call a node in messages. */
function nameOf<T>({ id, data }: OrgChartNode<T>): string {
  return (data as OrgChartCardData | null | undefined)?.name || id;
}

function isLetterM({ key, code }: KeyboardEvent): boolean {
  // Keyboards without Latin letters report another key, so use the position on those.
  const isLatin = /^[\x20-\x7e]$/.test(key);
  return isLatin ? key.toLowerCase() === 'm' : code === 'KeyM' && key.length === 1;
}

/** Picks one of four pieces of a texture. It depends on the id only, so that cards keep theirs. */
function grainOf(id: string): number {
  return Array.from(id).reduce((sum, character) => sum + character.codePointAt(0)!, 0) % 4;
}
