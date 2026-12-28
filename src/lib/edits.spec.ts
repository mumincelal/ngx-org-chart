import { insertNode, removeNode, replaceNode } from './edits';
import { buildHierarchy } from './hierarchy';
import { OrgChartNode } from './model';

const node = (id: string, ...children: OrgChartNode<null>[]): OrgChartNode<null> => ({
  id,
  data: null,
  ...(children.length > 0 && { children }),
});
const outline = (nodes: readonly OrgChartNode<null>[]): string =>
  nodes
    .map(({ id, children }) => (children?.length ? `${id}(${outline(children)})` : id))
    .join(' ');

describe('edits', () => {
  const nodes = [node('a', node('b', node('c')), node('d')), node('e')];
  const hierarchy = buildHierarchy(nodes);

  afterEach(() => expect(outline(nodes)).toBe('a(b(c) d) e'));

  it.each([
    ['c', 0, 'a(b(c(x)) d) e'],
    ['a', 0, 'a(x b(c) d) e'],
    ['a', 1, 'a(b(c) x d) e'],
    ['a', undefined, 'a(b(c) d x) e'],
    ['a', 99, 'a(b(c) d x) e'],
    [null, 1, 'a(b(c) d) x e'],
  ])('inserts below %s at %s', (parentId, index, expected) => {
    expect(outline(insertNode(hierarchy, node('x'), parentId, index))).toBe(expected);
  });

  it('removes a node with everything below it', () => {
    expect(outline(removeNode(hierarchy, 'b'))).toBe('a(d) e');
    expect(outline(removeNode(hierarchy, 'a'))).toBe('e');
  });

  it('shares unchanged branches, and keeps fields it does not know', () => {
    const extra = { ...node('p', node('q')), note: 'keep' };
    const before = [extra, node('r', node('s'))];
    const after = replaceNode(buildHierarchy(before), 'q', (old) => ({ ...old, id: 'z' }));
    expect(outline(after)).toBe('p(z) r(s)');
    expect(after[1]).toBe(before[1]);
    expect(after[0]).toMatchObject({ note: 'keep' });
  });

  it('does not make a node look unloaded once its last child is gone', () => {
    const before = [{ ...node('a', node('b')), hasChildren: true }];
    const [after] = removeNode(buildHierarchy(before), 'b');
    expect(after).toMatchObject({ children: [], hasChildren: false });
  });

  it('names an unknown node', () => {
    expect(() => removeNode(hierarchy, 'nobody')).toThrow(/no node "nobody"/);
  });
});
