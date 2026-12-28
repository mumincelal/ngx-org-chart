import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { NgxOrgChart, OrgChartNode, OrgChartTheme } from 'ngx-org-chart';
import { server } from 'vitest/browser';

import { NgxOrgChartMinimap } from './minimap';

const NODES: OrgChartNode[] = [
  {
    id: 'root',
    data: { name: 'Root' },
    children: Array.from({ length: 8 }, (_, i) => ({
      id: `${i}`,
      data: { name: `Child ${i}` },
      children: [{ id: `${i}.0`, data: { name: `Grandchild ${i}` } }],
    })),
  },
];

@Component({
  imports: [NgxOrgChart, NgxOrgChartMinimap],
  template: `
    <div [dir]="dir()">
      <!-- Placed first, so that it is drawn before the chart knows its nodes. -->
      <ngx-org-chart-minimap [chart]="chart" />
      <ngx-org-chart
        #chart
        [nodes]="nodes()"
        [theme]="theme()"
        [(zoom)]="zoom"
        [(selectedIds)]="selectedIds"
        [style.height.px]="250"
      />
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 600px;
    }
  `,
})
class Host {
  readonly nodes = signal(NODES);
  readonly theme = signal<OrgChartTheme>('default');
  readonly zoom = signal(1);
  readonly selectedIds = signal<readonly string[]>([]);
  readonly dir = signal<'ltr' | 'rtl'>('ltr');
  readonly chart = viewChild.required(NgxOrgChart);
}

describe(`NgxOrgChartMinimap in ${server.browser}`, () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
  const settle = async () => {
    for (let i = 0; i < 2; i++) {
      await fixture.whenStable();
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    }
    await fixture.whenStable();
  };
  const middle = (selector: string) => {
    const { left, top, width, height } = find(selector).getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  };
  const send = (type: string, { x, y }: { x: number; y: number }) =>
    find('svg').dispatchEvent(
      new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }),
    );
  /** How far a card is from the middle of the chart's view, sideways. */
  const distance = (id: string) =>
    Math.abs(middle(`[data-node-id="${id}"]`).x - middle('.scroller').x);

  beforeEach(async () => {
    // Made-up pointers cannot be captured.
    vi.spyOn(Element.prototype, 'setPointerCapture').mockReturnValue(undefined);
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    await settle();
  });
  afterEach(() => vi.restoreAllMocks());

  it('draws every card, and follows changes', async () => {
    const count = (selector: string) => find(selector).getAttribute('d')!.split('M').length - 1;
    expect(count('path.nodes')).toBe(17);
    expect(count('path.selected')).toBe(0);
    host.selectedIds.set(['3', 'unknown']);
    host.nodes.set([{ ...NODES[0], children: NODES[0].children!.slice(0, 4) }]);
    await settle();
    expect(count('path.nodes')).toBe(9);
    expect(count('path.selected')).toBe(1);
    host.nodes.set([]);
    await settle();
    expect(count('path.nodes')).toBe(0);
    expect(find('.view')).toBeNull();
  });

  it('has the theme of its chart', async () => {
    const looks = () =>
      ['ngx-org-chart-minimap', '.node'].map(
        (selector) => getComputedStyle(find(selector)).backgroundColor,
      );
    const before = looks();
    expect(before[0]).toBe(before[1]);
    host.theme.set('ocean');
    await settle();
    const after = looks();
    expect(after[0]).toBe(after[1]);
    expect(after[0]).not.toBe(before[0]);
  });

  describe.each(['ltr', 'rtl'] as const)('%s', (dir) => {
    beforeEach(async () => {
      host.dir.set(dir);
      await settle();
    });

    it('marks the part in view, while scrolling and zooming', async () => {
      const share = () =>
        find('.view').getBoundingClientRect().width /
        find('path.nodes').getBoundingClientRect().width;
      const expected = () => find('.scroller').clientWidth / find('.sizer').offsetWidth;
      find('.scroller').scrollLeft = dir === 'rtl' ? -500 : 500;
      await settle();
      expect(share()).toBeCloseTo(expected(), 1);
      host.zoom.set(0.5);
      await settle();
      expect(share()).toBeCloseTo(expected(), 1);

      // The start of the chart is on the same side in both.
      find('.scroller').scrollLeft = 0;
      await settle();
      const side = dir === 'rtl' ? 'right' : 'left';
      const distance =
        find('.view').getBoundingClientRect()[side] -
        find('path.nodes').getBoundingClientRect()[side];
      // Firefox includes the outline of the view, which is 1.5 pixels wide.
      expect(Math.abs(distance)).toBeLessThan(1);
    });

    it('goes where it is clicked', async () => {
      const drawing = find('path.nodes').getBoundingClientRect();
      const card = host.chart().layout().rects.get('5')!;
      const share = (card.x + card.width / 2) / host.chart().layout().width;
      const x =
        dir === 'rtl'
          ? drawing.right - share * drawing.width
          : drawing.left + share * drawing.width;
      expect(distance('5')).toBeGreaterThan(200);
      send('pointerdown', { x, y: drawing.top + 2 });
      send('lostpointercapture', { x, y: 0 });
      await settle();
      expect(distance('5')).toBeLessThan(3);
    });

    it('drags the view without a jump', async () => {
      host.chart().centerOn({ x: host.chart().layout().width / 2, y: 0 });
      await settle();
      const { scrollLeft } = find('.scroller');
      const { x, y } = middle('.view');
      send('pointerdown', { x: x + 5, y });
      expect(Math.abs(find('.scroller').scrollLeft - scrollLeft)).toBeLessThan(2);
      send('pointermove', { x: x + 25, y });
      await settle();
      expect(middle('.view').x).toBeCloseTo(x + 20, 0);
      send('lostpointercapture', { x, y });
      const end = find('.scroller').scrollLeft;
      send('pointermove', { x, y });
      expect(find('.scroller').scrollLeft).toBe(end);
    });
  });

  it('has no axe violations', async () => {
    const { violations } = await axe.run(fixture.nativeElement);
    expect(violations.map(({ id }) => id)).toEqual([]);
  });
});
