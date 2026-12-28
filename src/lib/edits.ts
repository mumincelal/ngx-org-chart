import { Hierarchy, HierarchyEntry } from './hierarchy';
import { OrgChartNode } from './model';

// Every function returns new nodes and shares all branches that did not change with the old ones.

export function insertNode<T>(
  hierarchy: Hierarchy<T>,
  node: OrgChartNode<T>,
  parentId: string | null,
  index?: number,
): OrgChartNode<T>[] {
  const parent = parentId === null ? null : entryOf(hierarchy, parentId);
  const siblings = childNodes(hierarchy, parent);
  siblings.splice(clampIndex(index, siblings.length), 0, node);
  return replaceChildren(parent, siblings);
}

export function removeNode<T>(hierarchy: Hierarchy<T>, id: string): OrgChartNode<T>[] {
  const { parent, position } = entryOf(hierarchy, id);
  const siblings = childNodes(hierarchy, parent);
  siblings.splice(position, 1);
  return replaceChildren(parent, siblings);
}

export function replaceNode<T>(
  hierarchy: Hierarchy<T>,
  id: string,
  change: (node: OrgChartNode<T>) => OrgChartNode<T>,
): OrgChartNode<T>[] {
  const { parent, position, node } = entryOf(hierarchy, id);
  const siblings = childNodes(hierarchy, parent);
  siblings[position] = change(node);
  return replaceChildren(parent, siblings);
}

/** Gives a node all of its children, after which there is nothing left to load. */
export function withChildren<T>(
  node: OrgChartNode<T>,
  children: readonly OrgChartNode<T>[],
): OrgChartNode<T> {
  return { ...node, children, ...(node.hasChildren && { hasChildren: false }) };
}

export function entryOf<T>(hierarchy: Hierarchy<T>, id: string): HierarchyEntry<T> {
  const entry = hierarchy.byId.get(id);
  if (!entry) {
    throw new Error(`ngx-org-chart: there is no node "${id}".`);
  }
  return entry;
}

/** Whether `entry` is `other` or lies somewhere below it. */
export function isWithin<T>(entry: HierarchyEntry<T> | null, other: HierarchyEntry<T>): boolean {
  for (let current = entry; current; current = current.parent) {
    if (current.id === other.id) {
      return true;
    }
  }
  return false;
}

export function clampIndex(index: number | undefined, length: number): number {
  return Math.max(0, Math.min(length, index ?? length));
}

function childNodes<T>(
  hierarchy: Hierarchy<T>,
  parent: HierarchyEntry<T> | null,
): OrgChartNode<T>[] {
  return (parent ? parent.children : hierarchy.roots).map((entry) => entry.node);
}

/** Copies the path from a parent up to its root, with other children for that parent. */
function replaceChildren<T>(
  parent: HierarchyEntry<T> | null,
  children: OrgChartNode<T>[],
): OrgChartNode<T>[] {
  let current = children;
  for (let entry = parent; entry; entry = entry.parent) {
    const siblings = entry.siblings.map((sibling) => sibling.node);
    siblings[entry.position] = withChildren(entry.node, current);
    current = siblings;
  }
  return current;
}
