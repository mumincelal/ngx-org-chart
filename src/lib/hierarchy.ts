import { OrgChartNode } from './model';

/** A node together with its place in the hierarchy. */
export interface HierarchyEntry<T> {
  readonly id: string;
  readonly node: OrgChartNode<T>;
  readonly parent: HierarchyEntry<T> | null;
  readonly children: readonly HierarchyEntry<T>[];
  /** Siblings including this node. For a root, all roots. */
  readonly siblings: readonly HierarchyEntry<T>[];
  /** Zero for a root. */
  readonly level: number;
  /** Zero-based place among the siblings. */
  readonly position: number;
  /** Zero-based place in reading order over the whole hierarchy. */
  readonly order: number;
}

export interface Hierarchy<T> {
  readonly roots: readonly HierarchyEntry<T>[];
  readonly byId: ReadonlyMap<string, HierarchyEntry<T>>;
}

type MutableEntry<T> = {
  -readonly [K in keyof HierarchyEntry<T>]: HierarchyEntry<T>[K];
};

/** Indexes nested nodes. Throws when an id is used twice or a node contains itself. */
export function buildHierarchy<T>(nodes: readonly OrgChartNode<T>[]): Hierarchy<T> {
  const byId = new Map<string, HierarchyEntry<T>>();

  const createSiblings = (
    siblingNodes: readonly OrgChartNode<T>[],
    parent: HierarchyEntry<T> | null,
  ): MutableEntry<T>[] => {
    const siblings: MutableEntry<T>[] = [];
    siblingNodes.forEach((node, position) =>
      siblings.push({
        id: node.id,
        node,
        parent,
        children: [],
        siblings,
        level: parent ? parent.level + 1 : 0,
        position,
        order: 0,
      }),
    );
    return siblings;
  };

  const roots = createSiblings(nodes, null);
  const stack = [...roots].reverse();

  for (let entry = stack.pop(); entry; entry = stack.pop()) {
    if (byId.has(entry.id)) {
      throw new Error(
        hasAncestor(entry, entry.id)
          ? `ngx-org-chart: node "${entry.id}" is its own ancestor. A hierarchy cannot contain a cycle.`
          : `ngx-org-chart: node id "${entry.id}" is used more than once. Ids must be unique across the chart.`,
      );
    }
    entry.order = byId.size;
    byId.set(entry.id, entry);

    const children = createSiblings(entry.node.children ?? [], entry);
    entry.children = children;
    for (let i = children.length - 1; i >= 0; i--) {
      stack.push(children[i]);
    }
  }

  return { roots, byId };
}

/** Entries that are not hidden below a collapsed node, in reading order. */
export function visibleEntries<T>(
  hierarchy: Hierarchy<T>,
  collapsed: ReadonlySet<string>,
): HierarchyEntry<T>[] {
  const visible: HierarchyEntry<T>[] = [];
  const stack = [...hierarchy.roots].reverse();
  for (let entry = stack.pop(); entry; entry = stack.pop()) {
    visible.push(entry);
    if (!collapsed.has(entry.id)) {
      for (let i = entry.children.length - 1; i >= 0; i--) {
        stack.push(entry.children[i]);
      }
    }
  }
  return visible;
}

function hasAncestor<T>(entry: HierarchyEntry<T>, id: string): boolean {
  for (let ancestor = entry.parent; ancestor; ancestor = ancestor.parent) {
    if (ancestor.id === id) {
      return true;
    }
  }
  return false;
}
