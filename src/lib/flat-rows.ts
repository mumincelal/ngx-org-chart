import { isDevMode } from '@angular/core';

import { OrgChartNode } from './model';

type RowId = string | number;
type MutableNode<T> = OrgChartNode<T> & { children?: OrgChartNode<T>[] };

export interface FlatRowOptions<R, T> {
  /** Reads the row's id. Defaults to `row.id`. */
  id?: (row: R) => RowId;
  /** Reads the parent's id, `null` or `undefined` for a root. Defaults to `row.parentId`. */
  parentId?: (row: R) => RowId | null | undefined;
  /** Builds the node's data. Defaults to the row itself. */
  data?: (row: R) => T;
  /** Whether a row has children that are not in the rows, to load when it is expanded. */
  hasChildren?: (row: R) => boolean;
}

/**
 * Turns flat rows, as databases usually return them, into the nested nodes the chart takes.
 * Row order decides sibling order. A row whose parent is missing becomes a root.
 */
export function toOrgChartNodes<R, T = R>(
  rows: readonly R[],
  options: FlatRowOptions<R, T> = {},
): OrgChartNode<T>[] {
  const readId = options.id ?? ((row: R) => (row as { id: RowId }).id);
  const readParentId =
    options.parentId ?? ((row: R) => (row as { parentId?: RowId | null }).parentId);
  const readData = options.data ?? ((row: R) => row as unknown as T);

  const nodes = new Map<string, MutableNode<T>>();
  const parentIds = new Map<string, string>();

  for (const row of rows) {
    const id = String(readId(row));
    if (nodes.has(id)) {
      throw new Error(`ngx-org-chart: row id "${id}" is used more than once.`);
    }
    nodes.set(id, {
      id,
      data: readData(row),
      ...(options.hasChildren?.(row) && { hasChildren: true }),
    });
    const parentId = readParentId(row);
    if (parentId !== null && parentId !== undefined) {
      parentIds.set(id, String(parentId));
    }
  }

  const roots: OrgChartNode<T>[] = [];
  for (const [id, node] of nodes) {
    const parentId = parentIds.get(id);
    const parent = parentId === undefined ? undefined : nodes.get(parentId);
    if (parent) {
      (parent.children ??= []).push(node);
      continue;
    }
    roots.push(node);
    if (parentId !== undefined) {
      parentIds.delete(id);
      if (isDevMode()) {
        console.warn(
          `ngx-org-chart: row "${id}" has parent "${parentId}", which is not in the rows. It is shown as a root.`,
        );
      }
    }
  }

  throwOnCycle(parentIds);
  return roots;
}

function throwOnCycle(parentIds: ReadonlyMap<string, string>): void {
  const safe = new Set<string>();
  for (const start of parentIds.keys()) {
    const path = new Set<string>();
    let id: string | undefined = start;
    while (id !== undefined && !safe.has(id)) {
      if (path.has(id)) {
        throw new Error(
          `ngx-org-chart: row "${id}" is its own ancestor. A hierarchy cannot contain a cycle.`,
        );
      }
      path.add(id);
      id = parentIds.get(id);
    }
    path.forEach((seen) => safe.add(seen));
  }
}
