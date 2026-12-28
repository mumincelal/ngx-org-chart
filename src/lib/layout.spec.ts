import { buildHierarchy, HierarchyEntry, visibleEntries } from './hierarchy';
import { computeLayout } from './layout';
import {
  OrgChartDirection,
  OrgChartLayout,
  OrgChartNode,
  OrgChartRect,
  OrgChartSize,
} from './model';

type TestNode = OrgChartNode<null>;

const SIBLING_GAP = 20;
const LEVEL_GAP = 40;

function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Attaches each new node to a random earlier one, which gives very uneven trees. */
function randomNodes(count: number, random: () => number): TestNode[] {
  const all = Array.from({ length: count }, (_, i) => ({
    id: `${i}`,
    data: null,
    children: [] as TestNode[],
  }));
  const roots = [all[0]];
  for (const node of all.slice(1)) {
    const parent = Math.floor(random() * (Number(node.id) + 0.3));
    (parent === Number(node.id) ? roots : all[parent].children).push(node);
  }
  return roots;
}

function mirror(nodes: readonly TestNode[]): TestNode[] {
  return nodes.map((node) => ({ ...node, children: mirror(node.children ?? []) })).reverse();
}

function arrange(
  nodes: readonly TestNode[],
  sizes: ReadonlyMap<string, OrgChartSize>,
  direction: OrgChartDirection,
): { visible: HierarchyEntry<null>[]; layout: OrgChartLayout } {
  const visible = visibleEntries(buildHierarchy(nodes), new Set());
  const layout = computeLayout(visible, {
    direction,
    siblingGap: SIBLING_GAP,
    levelGap: LEVEL_GAP,
    sizeOf: (id) => sizes.get(id) ?? { width: 100, height: 50 },
  });
  return { visible, layout };
}

const crossAxis = (rect: OrgChartRect, direction: OrgChartDirection) =>
  direction === 'vertical'
    ? { start: rect.x, size: rect.width, main: rect.y }
    : { start: rect.y, size: rect.height, main: rect.x };

describe('computeLayout', () => {
  it('returns an empty layout for no nodes', () => {
    const { layout } = arrange([], new Map(), 'vertical');
    expect(layout).toEqual({ rects: new Map(), width: 0, height: 0 });
  });

  it('centers a parent over its children', () => {
    const { layout } = arrange(
      [
        {
          id: 'a',
          data: null,
          children: [
            { id: 'b', data: null },
            { id: 'c', data: null },
          ],
        },
      ],
      new Map(),
      'vertical',
    );
    expect(layout.rects.get('a')).toEqual({ x: 60, y: 0, width: 100, height: 50 });
    expect(layout.rects.get('b')).toEqual({ x: 0, y: 90, width: 100, height: 50 });
    expect(layout.rects.get('c')).toEqual({ x: 120, y: 90, width: 100, height: 50 });
    expect([layout.width, layout.height]).toEqual([220, 140]);
  });

  it('spreads small subtrees evenly between large ones', () => {
    const wide = (id: string): TestNode => ({
      id,
      data: null,
      children: [0, 1, 2, 3].map((i) => ({ id: `${id}${i}`, data: null })),
    });
    const { layout } = arrange(
      [
        {
          id: 'root',
          data: null,
          children: [wide('a'), { id: 'b', data: null }, { id: 'c', data: null }, wide('d')],
        },
      ],
      new Map(),
      'vertical',
    );
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => layout.rects.get(id)!.x);
    expect(b - a).toBeCloseTo(d - c);
  });

  describe.each(['vertical', 'horizontal'] as const)('with random %s trees', (direction) => {
    const cases = Array.from({ length: 300 }, (_, seed) => {
      const random = seededRandom(seed + 1);
      const nodes = randomNodes(2 + Math.floor(random() * 60), random);
      const sizes = new Map(
        visibleEntries(buildHierarchy(nodes), new Set()).map(({ id }) => [
          id,
          { width: 40 + random() * 300, height: 20 + random() * 200 },
        ]),
      );
      return { nodes, sizes, seed };
    });

    it('keeps the gap between neighbours on every level', () => {
      for (const { nodes, sizes, seed } of cases) {
        const { visible, layout } = arrange(nodes, sizes, direction);
        const levels: OrgChartRect[][] = [];
        visible.forEach(({ id, level }) => (levels[level] ??= []).push(layout.rects.get(id)!));
        for (const level of levels) {
          // Reading order within a level must also be the order on screen.
          for (let i = 1; i < level.length; i++) {
            const before = crossAxis(level[i - 1], direction);
            const after = crossAxis(level[i], direction);
            const gap = after.start - before.start - before.size;
            expect(gap, `seed ${seed}`).toBeGreaterThanOrEqual(SIBLING_GAP - 1e-6);
          }
        }
      }
    });

    it('centers every parent and keeps children beyond it', () => {
      for (const { nodes, sizes, seed } of cases) {
        const { visible, layout } = arrange(nodes, sizes, direction);
        const center = (id: string) => {
          const { start, size } = crossAxis(layout.rects.get(id)!, direction);
          return start + size / 2;
        };
        for (const { id, children } of visible.filter((entry) => entry.children.length > 0)) {
          const middle = (center(children[0].id) + center(children.at(-1)!.id)) / 2;
          expect(center(id), `seed ${seed}`).toBeCloseTo(middle, 6);
          const parent = layout.rects.get(id)!;
          const child = layout.rects.get(children[0].id)!;
          const gap =
            direction === 'vertical'
              ? child.y - parent.y - parent.height
              : child.x - parent.x - parent.width;
          expect(gap, `seed ${seed}`).toBeGreaterThanOrEqual(LEVEL_GAP - 1e-6);
        }
      }
    });

    it('stays inside its reported size', () => {
      for (const { nodes, sizes } of cases) {
        const { layout } = arrange(nodes, sizes, direction);
        const rects = [...layout.rects.values()];
        expect(Math.min(...rects.map((rect) => rect.x))).toBeCloseTo(0, 6);
        expect(Math.min(...rects.map((rect) => rect.y))).toBeCloseTo(0, 6);
        expect(Math.max(...rects.map((rect) => rect.x + rect.width))).toBeCloseTo(layout.width, 6);
        expect(Math.max(...rects.map((rect) => rect.y + rect.height))).toBeCloseTo(
          layout.height,
          6,
        );
      }
    });

    it('mirrors when the siblings are mirrored', () => {
      for (const { nodes, sizes, seed } of cases) {
        const { layout } = arrange(nodes, sizes, direction);
        const mirrored = arrange(mirror(nodes), sizes, direction).layout;
        const total = direction === 'vertical' ? layout.width : layout.height;
        for (const [id, rect] of layout.rects) {
          const { start, size } = crossAxis(rect, direction);
          const other = crossAxis(mirrored.rects.get(id)!, direction);
          expect(other.start, `seed ${seed}`).toBeCloseTo(total - start - size, 6);
        }
      }
    });
  });

  it('handles a chain thousands of levels deep', () => {
    let node: TestNode = { id: 'leaf', data: null };
    for (let i = 0; i < 5000; i++) {
      node = { id: `${i}`, data: null, children: [node] };
    }
    const { layout } = arrange([node], new Map(), 'vertical');
    expect(layout.rects.size).toBe(5001);
    expect(layout.width).toBe(100);
  });
});
