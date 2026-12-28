import { toOrgChartNodes } from './flat-rows';

describe('toOrgChartNodes', () => {
  it('nests rows in any order and turns numeric ids into strings', () => {
    const rows = [
      { id: 2, parentId: 1, name: 'Child' },
      { id: 1, parentId: null, name: 'Root' },
      { id: 3, parentId: 2, name: 'Grandchild' },
    ];
    const [root, ...others] = toOrgChartNodes(rows);
    expect(others).toEqual([]);
    expect(root.id).toBe('1');
    expect(root.data).toBe(rows[1]);
    expect(root.children?.[0].id).toBe('2');
    expect(root.children?.[0].children?.[0].id).toBe('3');
  });

  it('reads custom columns', () => {
    const [root] = toOrgChartNodes(
      [
        { key: 'a', boss: undefined, label: 'A' },
        { key: 'b', boss: 'a', label: 'B' },
      ],
      { id: (row) => row.key, parentId: (row) => row.boss, data: (row) => ({ name: row.label }) },
    );
    expect(root.data.name).toBe('A');
    expect(root.children?.[0].data.name).toBe('B');
  });

  it('shows a row whose parent is missing as a root, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const nodes = toOrgChartNodes([
      { id: 'a', parentId: null },
      { id: 'b', parentId: 'gone' },
    ]);
    expect(nodes.map(({ id }) => id)).toEqual(['a', 'b']);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('"gone"'));
    warn.mockRestore();
  });

  it('names a duplicate id', () => {
    expect(() => toOrgChartNodes([{ id: 1 }, { id: '1' }])).toThrow(/"1" is used more than once/);
  });

  it('names a row on the cycle, not one that merely leads to it', () => {
    const rows = [
      { id: 'root', parentId: null },
      { id: 'outside', parentId: 'x' },
      { id: 'x', parentId: 'y' },
      { id: 'y', parentId: 'x' },
    ];
    expect(() => toOrgChartNodes(rows)).toThrow(/row "[xy]" is its own ancestor/);
  });
});
