import { connectorPath, ConnectorOptions } from './connectors';

const parent = { x: 100, y: 0, width: 100, height: 40 };
const child = { x: 0, y: 100, width: 100, height: 40 };
const options: ConnectorOptions = {
  direction: 'vertical',
  shape: 'elbow',
  levelGap: 60,
  markerLength: 0,
};

const numbers = (path: string) => path.match(/-?[\d.]+/g)!.map(Number);
const firstPoint = (path: string) => numbers(path).slice(0, 2);
const lastPoint = (path: string) => numbers(path).slice(-2);

describe('connectorPath', () => {
  it.each(['elbow', 'curve', 'straight'] as const)('joins facing edges with a %s', (shape) => {
    const path = connectorPath(parent, child, { ...options, shape });
    expect(firstPoint(path)).toEqual([150, 40]);
    expect(lastPoint(path)).toEqual([50, 100]);
  });

  it('runs from side to side in a horizontal chart', () => {
    const right = { x: 160, y: 50, width: 100, height: 40 };
    const left = { x: 0, y: 0, width: 100, height: 40 };
    const path = connectorPath(left, right, { ...options, direction: 'horizontal' });
    expect(firstPoint(path)).toEqual([100, 20]);
    expect(lastPoint(path)).toEqual([160, 70]);
  });

  it('leaves room for a marker', () => {
    const elbow = connectorPath(parent, child, { ...options, markerLength: 8 });
    expect(lastPoint(elbow)).toEqual([50, 92]);

    const straight = connectorPath(parent, child, {
      ...options,
      shape: 'straight',
      markerLength: 8,
    });
    const [x, y] = lastPoint(straight);
    expect(Math.hypot(50 - x, 100 - y)).toBeCloseTo(8, 1);
  });

  it('draws one line when the child is right below', () => {
    expect(connectorPath(parent, { ...child, x: 100 }, options)).toBe('M 150 40 L 150 100');
  });
});
