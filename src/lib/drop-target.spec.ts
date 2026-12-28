import { dropLine, findDropTarget } from './drop-target';
import { buildHierarchy, visibleEntries } from './hierarchy';

const visible = visibleEntries(
  buildHierarchy([
    { id: 'a', data: null },
    { id: 'b', data: null },
  ]),
  new Set(),
);

describe('findDropTarget', () => {
  const rects = new Map([
    ['a', { x: 0, y: 0, width: 100, height: 40 }],
    ['b', { x: 120, y: 0, width: 100, height: 40 }],
  ]);
  const options = { direction: 'vertical', siblingGap: 20 } as const;

  it.each([
    [50, 20, { id: 'a', place: 'inside' }],
    [10, 20, { id: 'a', place: 'before' }],
    [90, 20, { id: 'a', place: 'after' }],
    [105, 20, { id: 'a', place: 'after' }],
    [115, 20, { id: 'b', place: 'before' }],
    [50, 60, null],
    [300, 20, null],
  ])('reads %s, %s', (x, y, expected) => {
    expect(findDropTarget({ x, y }, visible, rects, options)).toEqual(expected);
  });

  it('leaves no dead zone between siblings that are far apart', () => {
    const apart = new Map([
      ['a', { x: 0, y: 0, width: 100, height: 40 }],
      ['b', { x: 500, y: 0, width: 100, height: 40 }],
    ]);
    const at = (x: number) => findDropTarget({ x, y: 20 }, visible, apart, options);
    expect(at(290)).toEqual({ id: 'a', place: 'after' });
    expect(at(300)).not.toBeNull();
    expect(at(310)).toEqual({ id: 'b', place: 'before' });
  });

  it('uses the other axis in a horizontal chart', () => {
    const stacked = new Map([
      ['a', { x: 0, y: 0, width: 100, height: 40 }],
      ['b', { x: 0, y: 60, width: 100, height: 40 }],
    ]);
    const target = findDropTarget({ x: 50, y: 55 }, visible, stacked, {
      direction: 'horizontal',
      siblingGap: 20,
    });
    expect(target).toEqual({ id: 'b', place: 'before' });
  });

  it('draws the line in the middle of the gap', () => {
    expect(dropLine(rects.get('a')!, 'after', options)).toEqual({
      x: 108,
      y: 0,
      width: 4,
      height: 40,
    });
  });
});
