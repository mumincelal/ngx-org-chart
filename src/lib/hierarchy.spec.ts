import { buildHierarchy, visibleEntries } from './hierarchy';
import { OrgChartNode } from './model';

const node = (id: string, ...children: OrgChartNode<null>[]): OrgChartNode<null> => ({
  id,
  data: null,
  children,
});

describe('buildHierarchy', () => {
  it('records level, position and reading order', () => {
    const { byId } = buildHierarchy([node('a', node('b', node('c')), node('d')), node('e')]);
    const summary = [...byId.values()].map(({ id, level, position, order, siblings }) => [
      id,
      level,
      position,
      order,
      siblings.length,
    ]);
    expect(summary).toEqual([
      ['a', 0, 0, 0, 2],
      ['b', 1, 0, 1, 2],
      ['c', 2, 0, 2, 1],
      ['d', 1, 1, 3, 2],
      ['e', 0, 1, 4, 2],
    ]);
  });

  it('names an id that is used twice', () => {
    expect(() => buildHierarchy([node('a', node('b')), node('b')])).toThrow(
      /"b" is used more than once/,
    );
  });

  it('names a node that contains itself', () => {
    const loop = { id: 'a', data: null, children: [] as OrgChartNode<null>[] };
    loop.children.push(node('b', loop));
    expect(() => buildHierarchy([loop])).toThrow(/"a" is its own ancestor/);
  });
});

describe('visibleEntries', () => {
  it('leaves out everything below a collapsed node', () => {
    const hierarchy = buildHierarchy([node('a', node('b', node('c')), node('d'))]);
    const ids = visibleEntries(hierarchy, new Set(['b'])).map(({ id }) => id);
    expect(ids).toEqual(['a', 'b', 'd']);
  });
});
