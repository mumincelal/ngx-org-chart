import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { server, userEvent } from 'vitest/browser';

import { toOrgChartNodes } from './flat-rows';
import {
  OrgChartCardData,
  OrgChartConnectorMarker,
  OrgChartConnectorShape,
  OrgChartDirection,
  OrgChartNode,
  OrgChartTheme,
} from './model';
import { NgxOrgChart } from './ngx-org-chart';
import { NgxOrgChartCard } from './ngx-org-chart-card';

// These specs cover what jsdom cannot: real layout, painting, focus and key presses.

const node = (
  id: string,
  title: string,
  children: OrgChartNode[] = [],
): OrgChartNode<OrgChartCardData> => ({ id, data: { name: `Person ${id}`, title }, children });

const NODES: OrgChartNode[] = [
  node('a', 'Chief Executive', [
    node('b', 'Technology', [node('b1', 'Engineer'), node('b2', 'Engineer')]),
    node('c', 'Finance'),
    node('d', 'A very long title that has to wrap over several lines to fit inside the card', [
      node('d1', 'Partner'),
      node('d2', 'Partner'),
      node('d3', 'Partner'),
    ]),
  ]),
  node('x', 'Board', [node('x1', 'Chair')]),
];

@Component({
  imports: [NgxOrgChart, NgxOrgChartCard],
  template: `
    <button type="button" id="before">Before</button>
    <ngx-org-chart
      [style.color-scheme]="mode()"
      [theme]="theme()"
      [(nodes)]="nodes"
      [movable]="movable()"
      [loadChildren]="loadChildren"
      (nodeClick)="clicks = clicks + 1"
      [direction]="direction()"
      [connectorShape]="shape()"
      [connectorMarker]="marker()"
      [(selectedIds)]="selectedIds"
      [(collapsedIds)]="collapsedIds"
      [(zoom)]="zoom"
      [wheelZoom]="wheelZoom()"
      [zoomControls]="zoomControls()"
      [dir]="dir()"
    >
      @if (custom()) {
        <ng-template ngxOrgChartCard let-node>
          <div style="padding: 12px">
            {{ node.data.name }}
            <button type="button" class="mail" (click)="message = 'mail ' + node.id">Mail</button>
            <button type="button" class="call" (click)="message = 'call ' + node.id">Call</button>
          </div>
        </ng-template>
      }
    </ngx-org-chart>
    <button type="button" id="after">After</button>
  `,
  styles: `
    :host {
      display: block;
      width: 800px;
    }
    ngx-org-chart {
      height: 500px;
      background: light-dark(white, #14171e);
    }
  `,
})
class Host {
  readonly nodes = signal<OrgChartNode[]>(NODES);
  readonly direction = signal<OrgChartDirection>('vertical');
  readonly shape = signal<OrgChartConnectorShape>('elbow');
  readonly marker = signal<OrgChartConnectorMarker>('none');
  readonly mode = signal<'light' | 'dark'>('light');
  readonly theme = signal<OrgChartTheme>('default');
  readonly custom = signal(false);
  readonly selectedIds = signal<readonly string[]>([]);
  readonly collapsedIds = signal<readonly string[]>([]);
  readonly zoom = signal(1);
  readonly wheelZoom = signal(false);
  readonly zoomControls = signal(false);
  readonly dir = signal<'ltr' | 'rtl'>('ltr');
  readonly chart = viewChild.required(NgxOrgChart);
  readonly movable = signal(false);
  readonly loadChildren = ({ id }: OrgChartNode) => {
    this.loads.push(id);
    return new Promise<OrgChartNode[]>((resolve) => (this.answer = resolve));
  };
  readonly loads: string[] = [];
  answer: (children: OrgChartNode[]) => void = () => undefined;
  clicks = 0;
  message = '';
}

describe(`NgxOrgChart in ${server.browser}`, () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const root = () => fixture.nativeElement as HTMLElement;
  const card = (id: string) => root().querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  const cards = () => [...root().querySelectorAll<HTMLElement>('[data-node-id]')];
  const toggle = (id: string) => card(id).querySelector<HTMLElement>(':scope > button')!;
  const nextFrame = () =>
    new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
  /** Lets Angular render and the resize observer report. */
  const settle = async () => {
    await fixture.whenStable();
    await nextFrame();
    await fixture.whenStable();
  };

  /** Pixels on screen between the end of a connector and the middle of its child's near edge. */
  const distanceToChild = (path: SVGPathElement) => {
    const end = path.getPointAtLength(path.getTotalLength());
    const surface = path.ownerSVGElement!.getBoundingClientRect();
    const child = card(path.getAttribute('data-child-id')!).getBoundingClientRect();
    const isMirrored = host.dir() === 'rtl';
    const x = isMirrored ? surface.right - end.x * host.zoom() : surface.left + end.x * host.zoom();
    const y = surface.top + end.y * host.zoom();
    return host.direction() === 'vertical'
      ? Math.hypot(x - (child.left + child.width / 2), y - child.top)
      : Math.hypot(x - (isMirrored ? child.right : child.left), y - (child.top + child.height / 2));
  };
  const scroller = () => root().querySelector<HTMLElement>('.scroller')!;
  const wideNodes = () => [
    node(
      'root',
      'Chief',
      ['1', '2', '3', '4', '5'].map((id) =>
        node(
          id,
          'Lead',
          [1, 2, 3, 4].map((i) => node(`${id}.${i}`, 'Member')),
        ),
      ),
    ),
  ];
  const centerX = (element: Element) => {
    const { left, width } = element.getBoundingClientRect();
    return left + width / 2;
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    await settle();
  });

  describe.each(['vertical', 'horizontal'] as const)('%s layout', (direction) => {
    it.each([false, true])('has no overlapping cards (custom cards: %s)', async (custom) => {
      host.direction.set(direction);
      host.custom.set(custom);
      await settle();

      const boxes = cards().map((element) => element.getBoundingClientRect());
      expect(boxes.length).toBe(11);
      const overlaps = boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
          ),
      );
      expect(overlaps).toEqual([]);
    });

    it.each(['elbow', 'curve', 'straight'] as const)(
      'ends every %s connector at the edge of its child',
      async (shape) => {
        host.direction.set(direction);
        host.shape.set(shape);
        await settle();

        const paths = [...root().querySelectorAll<SVGPathElement>('path.connector')];
        expect(paths.length).toBe(9);
        for (const path of paths) {
          expect(distanceToChild(path)).toBeLessThan(1.5);
        }
      },
    );
  });

  it('never paints cards at assumed positions first', async () => {
    const frames = new Set<string>();
    let count = 0;
    let recording = true;
    const second = TestBed.createComponent(Host);
    const record = () => {
      const items = [
        ...(second.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-node-id]'),
      ];
      if (items.length > 0) {
        count++;
        frames.add(items.map(({ style }) => `${style.left} ${style.top}`).join());
      }
      if (recording) {
        requestAnimationFrame(record);
      }
    };
    requestAnimationFrame(record);
    await expect.poll(() => count).toBeGreaterThan(5);
    recording = false;
    expect(frames.size).toBe(1);
  });

  it('follows a card that changes size', async () => {
    const before = card('b').getBoundingClientRect().top;
    card('a').style.height = '200px';
    await expect.poll(() => card('b').getBoundingClientRect().top).toBeGreaterThan(before + 100);
  });

  it('is a single tab stop, even with buttons in the cards', async () => {
    host.custom.set(true);
    await settle();
    root().querySelector<HTMLElement>('#before')!.focus();
    // Safari skips buttons by default, so count what is reachable as well as pressing Tab.
    const reachable = [...root().querySelectorAll<HTMLElement>('[role=tree] *')].filter(
      (element) => element.tabIndex >= 0,
    );
    expect(reachable).toEqual([card('a')]);

    await userEvent.tab();
    expect(document.activeElement).toBe(card('a'));
    await userEvent.tab();
    expect(card('a').parentElement!.contains(document.activeElement)).toBe(false);
  });

  it('goes into a card with Enter and back out with Escape', async () => {
    host.custom.set(true);
    await settle();
    card('a').focus();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(document.activeElement).toBe(card('b').querySelector('.mail'));
    // The controls of the entered card are back in the tab order, and only those.
    expect(card('b').querySelector<HTMLElement>('.call')!.tabIndex).toBe(0);
    expect(card('c').querySelector<HTMLElement>('.call')!.tabIndex).toBe(-1);

    await userEvent.keyboard('{Enter}');
    expect(host.message).toBe('mail b');
    expect(host.selectedIds()).toEqual([]);

    await userEvent.keyboard('{Escape}');
    expect(document.activeElement).toBe(card('b'));
    expect(card('b').querySelector<HTMLElement>('.call')!.tabIndex).toBe(-1);
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(card('c'));
  });

  it('takes controls that appear later out of the tab order', async () => {
    host.custom.set(true);
    await settle();
    const link = document.createElement('a');
    link.href = '#';
    card('c').querySelector('[data-ngx-org-content]')!.append(link);
    await expect.poll(() => link.tabIndex).toBe(-1);
  });

  it('moves arrow keys to match a horizontal chart', async () => {
    host.direction.set('horizontal');
    await settle();
    card('a').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(card('b'));
    expect(card('b').getBoundingClientRect().left).toBeGreaterThan(
      card('a').getBoundingClientRect().right,
    );
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(card('c'));
  });

  it('selects by mouse, Enter and Space', async () => {
    await userEvent.click(card('c'));
    expect(host.selectedIds()).toEqual(['c']);
    await userEvent.keyboard('{ArrowLeft}{Enter}');
    expect(host.selectedIds()).toEqual(['b']);
    await userEvent.keyboard(' ');
    expect(host.selectedIds()).toEqual([]);
  });

  it('keeps a toggled node under the pointer', async () => {
    // Wide enough that the browser can still scroll as far as needed once a branch is collapsed.
    host.nodes.set(wideNodes());
    await settle();
    toggle('3').scrollIntoView({ block: 'center', inline: 'center' });
    await settle();

    // The button gets wider when it shows a number, so compare its middle.
    const before = centerX(toggle('3'));
    const { top } = toggle('3').getBoundingClientRect();
    for (const visible of [16 + 6, 20 + 6, 16 + 6]) {
      toggle('3').click();
      await settle();
      expect(cards().length).toBe(visible);
      expect(Math.abs(toggle('3').getBoundingClientRect().top - top)).toBeLessThan(2);
      expect(Math.abs(centerX(toggle('3')) - before)).toBeLessThan(2);
    }
  });

  it('moves focus up when the focused node is collapsed away', async () => {
    card('b1').focus();
    host.chart().collapseAll();
    await settle();
    expect(cards().map((element) => element.dataset['nodeId'])).toEqual(['a', 'x']);
    expect(document.activeElement).toBe(card('a'));
  });

  it('can be themed from any ancestor', async () => {
    root().style.setProperty('--ngx-org-connector-color', 'rgb(1, 2, 3)');
    root().style.setProperty('--ngx-org-card-width', '300px');
    await expect.poll(() => card('a').getBoundingClientRect().width).toBeCloseTo(302, 0);
    expect(getComputedStyle(root().querySelector('path.connector')!).stroke).toBe('rgb(1, 2, 3)');
  });

  describe.each([
    'ocean',
    'forest',
    'sunset',
    'mono',
    'corporate',
    'executive',
    'paper',
    'glass',
  ] as const)('the %s theme', (theme) => {
    const accent = () => getComputedStyle(card('b')).borderTopColor;

    it('changes the colors, but neither sizes nor custom properties', async () => {
      host.selectedIds.set(['b']);
      await settle();
      const before = {
        accent: accent(),
        width: card('b').offsetWidth,
        height: card('b').offsetHeight,
      };
      host.theme.set(theme);
      await settle();
      expect(accent()).not.toBe(before.accent);
      expect(card('b').offsetWidth).toBe(before.width);
      expect(card('b').offsetHeight).toBe(before.height);
      root().style.setProperty('--ngx-org-accent-color', 'rgb(1, 2, 3)');
      expect(accent()).toBe('rgb(1, 2, 3)');
    });

    it.each(['light', 'dark'] as const)('is readable in %s mode', async (mode) => {
      host.theme.set(theme);
      host.mode.set(mode);
      await settle();
      // Axe skips text with a drawing behind it, which see-through cards have.
      root().querySelector<SVGElement>('.connectors')!.style.display = 'none';
      const { violations, passes } = await axe.run(root().querySelector('ngx-org-chart')!);
      expect(violations.map(({ id }) => id)).toEqual([]);
      expect(passes.map(({ id }) => id)).toContain('color-contrast');
    });
  });

  it('gives cards different pieces of a texture, and lets a plain background win', async () => {
    const styles = () => cards().map((element) => getComputedStyle(element));
    host.theme.set('wood');
    await settle();
    expect(styles().every(({ backgroundImage }) => backgroundImage.includes('feTurbulence'))).toBe(
      true,
    );
    expect(new Set(styles().map((style) => style.backgroundPosition)).size).toBe(4);
    const position = getComputedStyle(card('x')).backgroundPosition;
    toggle('a').click();
    await settle();
    expect(getComputedStyle(card('x')).backgroundPosition).toBe(position);
    root().style.setProperty('--ngx-org-card-background', 'rgb(1, 2, 3)');
    expect(styles().map((style) => style.backgroundImage)).toEqual(['none', 'none', 'none']);
  });

  describe.each(['light', 'dark'] as const)('accessibility in %s mode', (mode) => {
    it.each(['vertical', 'horizontal'] as const)(
      'has no axe violations (%s)',
      async (direction) => {
        host.mode.set(mode);
        host.direction.set(direction);
        host.selectedIds.set(['b']);
        host.chart().collapsedIds.set(['d']);
        await settle();
        const { violations, passes } = await axe.run(root().querySelector('ngx-org-chart')!);
        expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
        expect(passes.map(({ id }) => id)).toContain('color-contrast');
      },
    );
  });

  describe('zoom', () => {
    const wheel = (target: Element, init: WheelEventInit) => {
      const { left, top, width, height } = target.getBoundingClientRect();
      const event = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: left + width / 2,
        clientY: top + height / 2,
        ...init,
      });
      target.dispatchEvent(event);
      return event;
    };

    beforeEach(async () => {
      host.nodes.set(wideNodes());
      await settle();
      card('3').scrollIntoView({ block: 'nearest', inline: 'center' });
      await settle();
    });

    it('leaves the plain wheel to scrolling', async () => {
      expect(wheel(card('3'), { deltaY: -100 }).defaultPrevented).toBe(false);
      await settle();
      expect(host.zoom()).toBe(1);
      host.wheelZoom.set(true);
      await settle();
      expect(wheel(card('3'), { deltaY: -100 }).defaultPrevented).toBe(true);
      await settle();
      expect(host.zoom()).toBeGreaterThan(1);
    });

    it.each(['ltr', 'rtl'] as const)(
      'keeps the point under the pointer still (%s)',
      async (dir) => {
        host.dir.set(dir);
        await settle();
        card('3').scrollIntoView({ block: 'nearest', inline: 'center' });
        await settle();
        const start = centerX(card('3'));
        const width = card('3').getBoundingClientRect().width;
        for (const deltaY of [-10, -100, 30, 10]) {
          const before = centerX(card('3'));
          wheel(card('3'), { deltaY, ctrlKey: true });
          await settle();
          // Scrolling in whole pixels can be off by half a pixel each time.
          expect(Math.abs(centerX(card('3')) - before)).toBeLessThan(1);
        }
        expect(Math.abs(centerX(card('3')) - start)).toBeLessThan(2.5);
        expect(card('3').getBoundingClientRect().width / width).toBeCloseTo(host.zoom(), 2);
      },
    );

    it('adds up several wheel steps within one frame', async () => {
      const before = centerX(card('3'));
      for (let i = 0; i < 5; i++) {
        wheel(card('3'), { deltaY: -5, ctrlKey: true });
      }
      await settle();
      expect(host.zoom()).toBeCloseTo(Math.exp(0.25), 2);
      expect(Math.abs(centerX(card('3')) - before)).toBeLessThan(2);
    });

    it('keeps the middle of the view when zoom is set from outside', async () => {
      const middle = centerX(scroller());
      const offset = centerX(card('3')) - middle;
      host.zoom.set(0.6);
      await settle();
      expect(Math.abs(centerX(card('3')) - middle - offset * 0.6)).toBeLessThan(2);
    });

    it('stays within its limits', async () => {
      host.zoom.set(50);
      await settle();
      const normal = card('3').offsetWidth;
      expect(card('3').getBoundingClientRect().width / normal).toBeCloseTo(2, 2);
    });

    it('does not jump back after a wheel step at the limit', async () => {
      host.zoom.set(2);
      await settle();
      wheel(card('3'), { deltaY: -100, ctrlKey: true });
      await settle();
      scroller().scrollLeft += 300;
      const { scrollLeft } = scroller();
      card('5.4').style.height = '150px';
      await settle();
      expect(scroller().scrollLeft).toBe(scrollLeft);
    });

    it('treats a zoom that is not a number as the original size', async () => {
      host.zoom.set(NaN);
      await settle();
      expect(card('3').getBoundingClientRect().width).toBeCloseTo(card('3').offsetWidth, 0);
    });

    it('follows a trackpad pinch in Safari', async () => {
      const x = centerX(card('3'));
      const send = (type: string, scale: number, clientX: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        card('3').dispatchEvent(Object.assign(event, { scale, clientX, clientY: 100 }));
      };
      send('gesturestart', 1, x);
      send('gesturechange', 1.5, x + 20);
      await settle();
      send('gestureend', 1.5, x + 20);
      expect(host.zoom()).toBe(1.5);
      expect(Math.abs(centerX(card('3')) - x - 20)).toBeLessThan(2);
      send('gesturechange', 3, x);
      await settle();
      expect(host.zoom()).toBe(1.5);
    });

    // Only Chromium lets a script create touches.
    it.runIf(server.browser === 'chromium')('follows two fingers on a touch screen', async () => {
      const x = centerX(card('3'));
      const send = (type: string, from: number, to: number) => {
        const touches = [from, to].map(
          (clientX, identifier) =>
            new Touch({ identifier, target: card('3'), clientX, clientY: 100 }),
        );
        const event = new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches: type === 'touchend' ? [] : touches,
        });
        card('3').dispatchEvent(event);
        return event;
      };
      expect(send('touchstart', x - 50, x + 50).defaultPrevented).toBe(true);
      send('touchmove', x - 40, x + 40);
      await settle();
      expect(host.zoom()).toBeCloseTo(0.8, 2);
      expect(Math.abs(centerX(card('3')) - x)).toBeLessThan(2);

      // Same distance, so this only moves the chart along.
      send('touchmove', x - 10, x + 70);
      await settle();
      expect(host.zoom()).toBeCloseTo(0.8, 2);
      expect(Math.abs(centerX(card('3')) - x - 30)).toBeLessThan(2);
      send('touchend', 0, 0);
    });

    it('keeps connectors attached', async () => {
      host.zoom.set(0.5);
      await settle();
      const paths = [...root().querySelectorAll<SVGPathElement>('path.connector')];
      expect(Math.max(...paths.map(distanceToChild))).toBeLessThan(1.5);
    });

    it('fits the whole chart without scrollbars', async () => {
      host.chart().fit();
      await settle();
      expect(host.zoom()).toBeLessThan(0.2);
      const { scrollWidth, clientWidth, scrollHeight, clientHeight } = scroller();
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      expect(scrollHeight).toBeLessThanOrEqual(clientHeight);
    });

    it('fits by width alone when the element grows with the chart', async () => {
      root().querySelector<HTMLElement>('ngx-org-chart')!.style.height = 'auto';
      host.chart().fit();
      await settle();
      const first = host.zoom();
      host.chart().fit();
      await settle();
      expect(host.zoom()).toBe(first);
      expect(scroller().scrollWidth).toBeLessThanOrEqual(scroller().clientWidth);
    });

    it('does not enlarge a small chart to fit', async () => {
      host.nodes.set([node('only', 'One')]);
      host.zoom.set(0.5);
      await settle();
      host.chart().fit();
      await settle();
      expect(host.zoom()).toBe(1);
    });

    it('offers buttons that pass axe and stop at the limits', async () => {
      host.zoomControls.set(true);
      await settle();
      const button = (name: string) =>
        root().querySelector<HTMLElement>(`button[aria-label="${name}"]`)!;
      await userEvent.click(button('Zoom in'));
      expect(host.zoom()).toBe(1.25);
      await userEvent.click(button('Zoom out'));
      expect(host.zoom()).toBe(1);
      await userEvent.click(button('Fit to screen'));
      await settle();
      expect(host.zoom()).toBeLessThan(0.2);
      host.zoom.set(0.1);
      await settle();
      expect(button('Zoom out').getAttribute('aria-disabled')).toBe('true');
      host.zoom.set(1);
      await settle();
      const { violations } = await axe.run(root().querySelector('.zoom-controls')!);
      expect(violations.map(({ id }) => id)).toEqual([]);
    });
  });

  it('pans when the background is dragged, but not from a card', async () => {
    host.nodes.set(wideNodes());
    await settle();
    scroller().scrollLeft = 400;
    const { left, bottom } = scroller().getBoundingClientRect();
    const drag = (target: Element) => {
      // Capturing needs a real pointer, which a made-up event does not have.
      vi.spyOn(scroller(), 'setPointerCapture').mockImplementation(() => undefined);
      const init = { bubbles: true, pointerType: 'mouse', clientY: bottom - 60 };
      target.dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: left + 300 }));
      scroller().dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: left + 200 }));
      scroller().dispatchEvent(new PointerEvent('lostpointercapture', init));
      scroller().dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: left }));
    };
    drag(card('2'));
    expect(scroller().scrollLeft).toBe(400);
    drag(scroller());
    expect(scroller().scrollLeft).toBe(500);
  });

  describe('focusNode', () => {
    it('expands what hides the node, focuses it and scrolls it to the middle', async () => {
      host.nodes.set(wideNodes());
      host.collapsedIds.set(['root', '4', '2']);
      await settle();
      expect(cards().length).toBe(1);

      expect(host.chart().focusNode('4.2')).toBe(true);
      await settle();
      expect(host.collapsedIds()).toEqual(['2']);
      expect(document.activeElement).toBe(card('4.2'));
      expect(Math.abs(centerX(card('4.2')) - centerX(scroller()))).toBeLessThan(2);
    });

    it('reports an unknown id', () => {
      expect(host.chart().focusNode('nobody')).toBe(false);
    });
  });

  describe('right-to-left', () => {
    it.each(['vertical', 'horizontal'] as const)('mirrors a %s chart', async (direction) => {
      host.direction.set(direction);
      host.marker.set('arrow');
      host.zoom.set(0.8);
      await settle();
      const measure = () => {
        const surface = root().querySelector('.surface')!.getBoundingClientRect();
        return cards().map((element) => {
          const box = element.getBoundingClientRect();
          return { start: box.left - surface.left, end: surface.right - box.right, top: box.top };
        });
      };
      const leftToRight = measure();
      host.dir.set('rtl');
      await settle();
      const rightToLeft = measure();
      leftToRight.forEach((box, i) => {
        expect(rightToLeft[i].end).toBeCloseTo(box.start, 0);
        expect(rightToLeft[i].top).toBeCloseTo(box.top, 0);
      });

      host.marker.set('none');
      await settle();
      const paths = [...root().querySelectorAll<SVGPathElement>('path.connector')];
      expect(Math.max(...paths.map(distanceToChild))).toBeLessThan(1.5);
      const edge = card('a').getBoundingClientRect();
      const button = toggle('a').getBoundingClientRect();
      const x = direction === 'vertical' ? edge.left + edge.width / 2 : edge.left;
      expect(Math.abs(button.left + button.width / 2 - x)).toBeLessThan(2);
    });

    it('moves arrow keys with what is on screen', async () => {
      host.dir.set('rtl');
      await settle();
      card('b').focus();
      await userEvent.keyboard('{ArrowLeft}');
      expect(document.activeElement).toBe(card('c'));
      expect(centerX(card('c'))).toBeLessThan(centerX(card('b')));

      host.direction.set('horizontal');
      await settle();
      await userEvent.keyboard('{ArrowRight}');
      expect(document.activeElement).toBe(card('a'));
      expect(centerX(card('a'))).toBeGreaterThan(centerX(card('c')));
    });
  });

  describe('dragging', () => {
    const middle = (element: Element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    };
    const send = (type: string, { x, y }: { x: number; y: number }, pointerType = 'mouse') => {
      const target = document.elementFromPoint(x, y) ?? document.body;
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          isPrimary: true,
          pointerId: 7,
          pointerType,
          clientX: x,
          clientY: y,
        }),
      );
    };
    const childrenOf = (id: string) => {
      const find = (nodes: readonly OrgChartNode[]): OrgChartNode | undefined =>
        nodes.find((item) => item.id === id) ??
        nodes.map((item) => find(item.children ?? [])).find(Boolean);
      return (find(host.nodes())?.children ?? []).map((child) => child.id);
    };
    const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

    beforeEach(async () => {
      host.movable.set(true);
      host.zoom.set(0.5);
      await settle();
    });

    it('moves a node with a real mouse, without clicking it', async () => {
      await userEvent.dragAndDrop(card('b'), card('c'));
      await settle();
      expect(childrenOf('c')).toEqual(['b']);
      expect(childrenOf('b')).toEqual(['b1', 'b2']);
      expect(host.clicks).toBe(0);
      expect(host.selectedIds()).toEqual([]);
      expect(document.activeElement).toBe(card('b'));
      expect(root().querySelector('.ghost')).toBeNull();
    });

    it.each([
      ['vertical', 'ltr'],
      ['vertical', 'rtl'],
      ['horizontal', 'ltr'],
      ['horizontal', 'rtl'],
    ] as const)('drops between siblings (%s, %s)', async (direction, dir) => {
      host.direction.set(direction);
      host.dir.set(dir);
      await settle();
      const [c, d] = [middle(card('c')), middle(card('d'))];
      const gap = { x: (c.x + d.x) / 2, y: c.y };
      if (direction === 'horizontal') {
        const above = card('c').getBoundingClientRect().bottom;
        gap.x = c.x;
        gap.y = (above + card('d').getBoundingClientRect().top) / 2;
      }
      send('pointerdown', middle(card('b')));
      send('pointermove', gap);
      await settle();
      const line = middle(root().querySelector('.drop-line')!);
      const isBetween = (value: number, a: number, b: number) =>
        value > Math.min(a, b) && value < Math.max(a, b);
      expect(
        direction === 'horizontal' ? isBetween(line.y, c.y, d.y) : isBetween(line.x, c.x, d.x),
      ).toBe(true);
      send('pointerup', gap);
      await settle();
      expect(childrenOf('a')).toEqual(['c', 'b', 'd']);
    });

    it('shows a copy below the pointer and marks the target', async () => {
      const from = middle(card('b'));
      const to = middle(card('c'));
      send('pointerdown', from);
      send('pointermove', to);
      await settle();
      const ghost = root().querySelector('.ghost')!;
      expect(Math.hypot(middle(ghost).x - to.x, middle(ghost).y - to.y)).toBeLessThan(2);
      expect(ghost.getBoundingClientRect().width).toBeCloseTo(
        card('b').getBoundingClientRect().width,
        0,
      );
      expect(card('c').classList).toContain('drop-inside');
      expect(card('b1').classList).toContain('moving');

      // Neither below itself nor on empty space.
      for (const nowhere of [middle(card('b1')), { x: to.x, y: to.y + 200 }]) {
        send('pointermove', nowhere);
        await settle();
        expect(root().querySelector('.drop-inside, .drop-line')).toBeNull();
      }
      send('pointerup', { x: to.x, y: to.y + 200 });
      await settle();
      expect(host.nodes()).toBe(NODES);
      expect(root().querySelector('.ghost, .moving')).toBeNull();
    });

    it('stops with Escape', async () => {
      send('pointerdown', middle(card('b')));
      send('pointermove', middle(card('c')));
      await userEvent.keyboard('{Escape}');
      send('pointerup', middle(card('c')));
      await settle();
      expect(host.nodes()).toBe(NODES);
    });

    it('puts a node into a root, not next to it', async () => {
      const { right, top, height } = card('x').getBoundingClientRect();
      send('pointerdown', middle(card('c')));
      send('pointermove', { x: right - 3, y: top + height / 2 });
      await settle();
      expect(card('x').classList).toContain('drop-inside');
      send('pointerup', { x: right - 3, y: top + height / 2 });
      await settle();
      expect(childrenOf('x')).toEqual(['x1', 'c']);
      expect(host.nodes().length).toBe(2);
    });

    it('needs a long press on a touch screen, so that scrolling still works', async () => {
      const [from, to] = [middle(card('b')), middle(card('c'))];
      send('pointerdown', from, 'touch');
      send('pointermove', to, 'touch');
      send('pointerup', to, 'touch');
      await settle();
      expect(host.nodes()).toBe(NODES);

      send('pointerdown', from, 'touch');
      await wait(450);
      send('pointermove', to, 'touch');
      send('pointerup', to, 'touch');
      await settle();
      expect(childrenOf('c')).toEqual(['b']);
    });

    it('expands a collapsed node that a card is held over', async () => {
      host.collapsedIds.set(['d']);
      await settle();
      send('pointerdown', middle(card('c')));
      send('pointermove', middle(card('d')));
      await wait(400);
      expect(card('d1')).toBeNull();
      await wait(400);
      await settle();
      expect(card('d1')).not.toBeNull();
      send('pointercancel', middle(card('d')));
      await settle();
      expect(host.nodes()).toBe(NODES);
    });

    it('scrolls when a card is held at the edge', async () => {
      host.nodes.set(wideNodes());
      host.zoom.set(1);
      await settle();
      scroller().scrollLeft = 0;
      const { right, top } = scroller().getBoundingClientRect();
      const first = card('1.1');
      send('pointerdown', middle(first));
      send('pointermove', { x: right - 5, y: top + 200 });
      await expect.poll(() => scroller().scrollLeft).toBeGreaterThan(100);
      send('pointercancel', { x: right - 5, y: top + 200 });
      await nextFrame();
      const { scrollLeft } = scroller();
      await wait(100);
      expect(scroller().scrollLeft).toBe(scrollLeft);
    });

    it('does not start when moving is off, or from a button', async () => {
      host.custom.set(true);
      await settle();
      send('pointerdown', middle(card('b').querySelector('.mail')!));
      send('pointermove', middle(card('c')));
      expect(root().querySelector('.ghost')).toBeNull();
      send('pointerup', middle(card('c')));
      host.movable.set(false);
      await settle();
      send('pointerdown', { ...middle(card('b')), y: card('b').getBoundingClientRect().top + 3 });
      send('pointermove', middle(card('c')));
      expect(root().querySelector('.ghost')).toBeNull();
      send('pointerup', middle(card('c')));
    });
  });

  it('explains a move without covering a card or the zoom buttons', async () => {
    host.movable.set(true);
    host.zoomControls.set(true);
    await settle();
    const top = card('b').getBoundingClientRect().top;
    host.chart().startMove('b');
    await settle();
    const banner = root().querySelector('.banner')!.getBoundingClientRect();
    const view = root().querySelector('.scroller')!.getBoundingClientRect();
    const buttons = root().querySelector('.zoom-controls')!.getBoundingClientRect();
    expect(banner.height).toBeGreaterThan(20);
    expect(banner.top).toBeGreaterThanOrEqual(view.bottom);
    expect(banner.top).toBeGreaterThanOrEqual(buttons.bottom);
    expect(card('b').getBoundingClientRect().top).toBeCloseTo(top, 0);
  });

  it('has no axe violations while moving, or while loading', async () => {
    host.movable.set(true);
    host.nodes.set([...NODES, { ...node('lazy', 'Loads'), hasChildren: true }]);
    await settle();
    toggle('lazy').click();
    host.chart().startMove('b');
    await settle();
    expect(card('lazy').getAttribute('aria-busy')).toBe('true');
    const { violations } = await axe.run(root().querySelector('ngx-org-chart')!);
    expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
  });

  it('keeps a node in place while its children load', async () => {
    const lazy = { ...node('lazy', 'Loads'), hasChildren: true };
    host.nodes.set([node('left', 'Wide', wideNodes()), lazy]);
    await settle();
    card('lazy').scrollIntoView({ block: 'nearest', inline: 'center' });
    await settle();
    const before = card('lazy').getBoundingClientRect().left;
    toggle('lazy').click();
    await settle();
    host.answer([1, 2, 3, 4, 5, 6].map((i) => node(`new${i}`, 'Loaded')));
    await expect.poll(() => card('new6')).not.toBeNull();
    await settle();
    expect(host.loads).toEqual(['lazy']);
    expect(Math.abs(card('lazy').getBoundingClientRect().left - before)).toBeLessThan(2);
  });

  it('stays responsive with 1,000 nodes', async () => {
    host.nodes.set(
      toOrgChartNodes(
        Array.from({ length: 1000 }, (_, i) => ({
          id: i,
          parentId: i === 0 ? null : Math.floor((i - 1) / 4),
          name: `Person ${i}`,
          title: `Role ${i % 17}`,
        })),
      ),
    );
    const time = async (action: () => void) => {
      await nextFrame();
      const start = performance.now();
      action();
      await nextFrame();
      return Math.round(performance.now() - start);
    };
    await settle();
    expect(cards().length).toBe(1000);

    card('1').focus();
    const timings = {
      select: await time(() => card('2').click()),
      collapse: await time(() => toggle('1').click()),
      expand: await time(() => toggle('1').click()),
      zoom: await time(() => host.zoom.set(0.5)),
      search: await time(() => host.chart().search('person 99')),
      move: await time(() => host.chart().moveNode('5', '3')),
    };
    expect(cards().length).toBe(1000);
    console.log(`${server.browser}, 1,000 nodes, ms: ${JSON.stringify(timings)}`);
    // Generous, because shared CI machines are slow. It catches a change in magnitude.
    expect(Math.max(...Object.values(timings))).toBeLessThan(1000);
  });
});
