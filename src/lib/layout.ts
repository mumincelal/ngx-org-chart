import { HierarchyEntry } from './hierarchy';
import { OrgChartDirection, OrgChartLayout, OrgChartRect, OrgChartSize } from './model';

export interface LayoutOptions {
  direction: OrgChartDirection;
  /** Space between neighbouring cards on the same level. */
  siblingGap: number;
  /** Space between one level and the next. */
  levelGap: number;
  sizeOf: (id: string) => OrgChartSize;
}

/**
 * How far a subtree reaches to each side of its top node, one item per level.
 * Stored deepest level first, so that adding a parent is a cheap `push`.
 */
interface Outline {
  start: number[];
  end: number[];
}

/**
 * Places every visible entry. `visible` must be in reading order, parents before children.
 *
 * The maths runs on two axes that do not depend on the direction: `cross`, along which siblings
 * are spread, and `main`, along which levels follow each other.
 */
export function computeLayout<T>(
  visible: readonly HierarchyEntry<T>[],
  options: LayoutOptions,
): OrgChartLayout {
  const vertical = options.direction === 'vertical';
  const count = visible.length;
  const indexById = new Map(visible.map((entry, index) => [entry.id, index]));
  const crossSize: number[] = [];
  const mainSize: number[] = [];
  const levelSize: number[] = [];

  visible.forEach((entry, index) => {
    const { width, height } = options.sizeOf(entry.id);
    crossSize[index] = vertical ? width : height;
    mainSize[index] = vertical ? height : width;
    levelSize[entry.level] = Math.max(levelSize[entry.level] ?? 0, mainSize[index]);
  });

  const childIndexes: number[][] = visible.map(() => []);
  const rootIndexes: number[] = [];
  visible.forEach((entry, index) => {
    const siblings = entry.parent ? childIndexes[indexById.get(entry.parent.id)!] : rootIndexes;
    siblings.push(index);
  });

  // Children come after their parent, so walking backwards finishes every subtree first.
  const offsetFromParent = new Array<number>(count).fill(0);
  const outlines = new Array<Outline | undefined>(count);
  const takeOutline = (index: number): Outline => {
    const outline = outlines[index]!;
    outlines[index] = undefined;
    return outline;
  };

  for (let index = count - 1; index >= 0; index--) {
    const children = childIndexes[index];
    let outline: Outline = { start: [], end: [] };
    if (children.length > 0) {
      const childOutlines = children.map(takeOutline);
      const centers = spreadSiblings(childOutlines, options.siblingGap);
      const middle = (centers[0] + centers[centers.length - 1]) / 2;
      const offsets = centers.map((center) => center - middle);
      children.forEach((child, i) => (offsetFromParent[child] = offsets[i]));
      outline = mergeOutlines(childOutlines, offsets);
    }
    const half = crossSize[index] / 2;
    outline.start.push(-half);
    outline.end.push(half);
    outlines[index] = outline;
  }

  const center = new Array<number>(count);
  const rootCenters = spreadSiblings(rootIndexes.map(takeOutline), options.siblingGap * 2);
  rootIndexes.forEach((root, i) => (center[root] = rootCenters[i]));

  const levelStart: number[] = [];
  levelSize.reduce((start, size, level) => {
    levelStart[level] = start;
    return start + size + options.levelGap;
  }, 0);

  let crossMin = Infinity;
  let crossMax = -Infinity;
  for (let index = 0; index < count; index++) {
    const parent = visible[index].parent;
    if (parent) {
      center[index] = center[indexById.get(parent.id)!] + offsetFromParent[index];
    }
    crossMin = Math.min(crossMin, center[index] - crossSize[index] / 2);
    crossMax = Math.max(crossMax, center[index] + crossSize[index] / 2);
  }

  const rects = new Map<string, OrgChartRect>();
  visible.forEach((entry, index) => {
    const cross = center[index] - crossSize[index] / 2 - crossMin;
    const main = levelStart[entry.level];
    rects.set(
      entry.id,
      vertical
        ? { x: cross, y: main, width: crossSize[index], height: mainSize[index] }
        : { x: main, y: cross, width: mainSize[index], height: crossSize[index] },
    );
  });

  const crossTotal = count > 0 ? crossMax - crossMin : 0;
  const mainTotal = count > 0 ? levelStart[levelStart.length - 1] + levelSize.at(-1)! : 0;
  return vertical
    ? { rects, width: crossTotal, height: mainTotal }
    : { rects, width: mainTotal, height: crossTotal };
}

/**
 * Finds centers for sibling subtrees so that no two overlap on any level.
 *
 * Packing towards the start leaves small subtrees stuck to their left neighbour, and packing
 * towards the end does the opposite. Both respect every minimum distance and are equally wide,
 * so their average respects them too, and it is symmetric.
 */
function spreadSiblings(outlines: readonly Outline[], gap: number): number[] {
  const towardsStart = pack(outlines, gap, 1);
  const towardsEnd = pack([...outlines].reverse(), gap, -1).reverse();
  const width = towardsStart.at(-1) ?? 0;
  return towardsStart.map((start, i) => (start + width - towardsEnd[i]) / 2);
}

function pack(outlines: readonly Outline[], gap: number, side: 1 | -1): number[] {
  // How far the subtrees placed so far reach on each level, counted from the top.
  const reach: number[] = [];
  return outlines.map(({ start, end }) => {
    const near = side === 1 ? start : end;
    const far = side === 1 ? end : start;
    const levels = near.length;
    const shared = Math.min(levels, reach.length);

    let position = reach.length === 0 ? 0 : -Infinity;
    for (let level = 0; level < shared; level++) {
      position = Math.max(position, reach[level] + gap - side * near[levels - 1 - level]);
    }
    for (let level = 0; level < levels; level++) {
      reach[level] = position + side * far[levels - 1 - level];
    }
    return position;
  });
}

function mergeOutlines(outlines: readonly Outline[], offsets: readonly number[]): Outline {
  if (outlines.length === 1) {
    // An only child sits right below its parent. Reusing its outline keeps long chains fast.
    return outlines[0];
  }
  const depth = Math.max(...outlines.map((outline) => outline.start.length));
  const start = new Array<number>(depth).fill(Infinity);
  const end = new Array<number>(depth).fill(-Infinity);
  outlines.forEach((outline, i) => {
    const shift = depth - outline.start.length;
    for (let level = 0; level < outline.start.length; level++) {
      const at = level + shift;
      start[at] = Math.min(start[at], outline.start[level] + offsets[i]);
      end[at] = Math.max(end[at], outline.end[level] + offsets[i]);
    }
  });
  return { start, end };
}
