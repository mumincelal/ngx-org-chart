import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  NgxOrgChart,
  NgxOrgChartCard,
  OrgChartNode,
  toOrgChartNodes,
  OrgChartTheme,
} from 'ngx-org-chart';
import { server } from 'vitest/browser';

import { downloadOrgChart, exportOrgChart } from './export';

function redImage(): Promise<Blob> {
  const context = new OffscreenCanvas(40, 40).getContext('2d')!;
  context.fillStyle = 'red';
  context.fillRect(0, 0, 40, 40);
  return context.canvas.convertToBlob();
}

function contrastOf(a: number[], b: number[]): number {
  const [dark, light] = [a, b]
    .map((color) => {
      const [red, green, blue] = color.map((value) =>
        value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

const NODES: OrgChartNode[] = [
  {
    id: 'a',
    data: { name: 'Ada Lovelace', title: 'Chief & <Founder>\u0001' },
    children: [
      { id: 'b', data: { name: 'Alan Turing' }, children: [{ id: 'b1', data: { name: 'Bo' } }] },
      { id: 'c', data: { name: 'Grace Hopper' } },
    ],
  },
];

@Component({
  imports: [NgxOrgChart, NgxOrgChartCard],
  template: `
    <ngx-org-chart
      connectorMarker="arrow"
      [nodes]="nodes()"
      [(zoom)]="zoom"
      [(collapsedIds)]="collapsedIds"
      [dir]="dir()"
      [style.color-scheme]="mode()"
      [theme]="theme()"
    >
      @if (custom()) {
        <ng-template ngxOrgChartCard let-node>
          <div class="custom">
            <b>{{ node.data.name }}</b><input [value]="node.id" />
          </div>
        </ng-template>
      }
    </ngx-org-chart>
  `,
  styles: `
    :host {
      display: block;
      width: 400px;
      color: rgb(0, 90, 0);
    }
    ngx-org-chart {
      height: 200px;
    }
    .custom {
      width: 120px;
      height: 60px;
      background: rgb(0, 0, 255);
      border: 4px solid black;
      color: rgb(255, 255, 0);
      box-shadow: 0 10px rgb(255, 0, 255);
    }
    .custom::after {
      content: '';
      display: block;
      width: 20px;
      height: 20px;
      background: rgb(0, 255, 0);
    }
    b {
      display: none;
    }
    input {
      display: none;
    }
  `,
})
class Host {
  readonly nodes = signal<OrgChartNode[]>(NODES);
  readonly zoom = signal(1);
  readonly collapsedIds = signal<readonly string[]>([]);
  readonly dir = signal<'ltr' | 'rtl'>('ltr');
  readonly mode = signal<'light' | 'dark'>('light');
  readonly theme = signal<OrgChartTheme>('default');
  readonly custom = signal(false);
  readonly chart = viewChild.required(NgxOrgChart);
}

describe(`Export in ${server.browser}`, () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    await fixture.whenStable();
  };
  const svgText = async () => (await exportOrgChart(host.chart(), 'svg')).text();
  /** Draws a file and returns a function that reads its color at a point of the layout. */
  const colorsOf = async (blob: Blob, scale = 2, padding = 24) => {
    const image = await createImageBitmap(blob);
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return (x: number, y: number) => [
      ...context.getImageData((x + padding) * scale, (y + padding) * scale, 1, 1).data,
    ];
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    await settle();
  });
  afterEach(() => vi.restoreAllMocks());

  it('has the whole chart in it, whatever the zoom level', async () => {
    const svg = await svgText();
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(document.querySelector('parsererror')).toBeNull();
    const text = document.querySelector('foreignObject')!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Ada Lovelace Chief & <Founder>');
    expect(text).toContain('Bo');
    expect(document.querySelectorAll('.connector, path[data-child-id]').length).toBe(3);
    expect(svg).not.toContain('data-symbol="−"');

    host.zoom.set(0.4);
    await settle();
    // The zoom level shows up in the styles, but the chart in the file overrides it.
    expect((await svgText()).replace(/transform:matrix\([^)]*\);/, '')).toBe(svg);
    expect(svg).toContain('style="transform: none;');
  });

  it('leaves out what is collapsed, and shows how much', async () => {
    host.collapsedIds.set(['b']);
    const svg = await svgText();
    expect(svg).toContain('data-symbol="+1"');
    expect(svg).not.toContain('>Bo<');
    // Shows a change from right before the call.
    host.chart().expandAll();
    expect(await svgText()).toContain('>Bo<');
  });

  it('draws a PNG at the wanted size, with cards and connectors', async () => {
    const { width, height, rects } = host.chart().layout();
    const blob = await exportOrgChart(host.chart(), 'png', { scale: 3, padding: 10 });
    expect(blob.type).toBe('image/png');
    const image = await createImageBitmap(blob);
    expect(image.width).toBe(Math.ceil(width + 20) * 3);
    expect(image.height).toBe(Math.ceil(height + 20) * 3);

    const colorAt = await colorsOf(blob, 3, 10);
    const { x, y, width: cardWidth, height: cardHeight } = rects.get('c')!;
    expect(colorAt(-5, -5)).toEqual([255, 255, 255, 255]);
    // The avatar, and the line that ends in the middle of the card.
    expect(colorAt(x + 16, y + cardHeight / 2)).toEqual([227, 232, 244, 255]);
    expect(colorAt(x + cardWidth / 2, y - 14)[0]).toBeLessThan(180);
  });

  it.each(['ltr', 'rtl'] as const)('keeps the styles of custom cards (%s)', async (dir) => {
    host.custom.set(true);
    host.dir.set(dir);
    await settle();
    const { width, rects } = host.chart().layout();
    const colorAt = await colorsOf(await exportOrgChart(host.chart(), 'png'));
    const { x, y } = rects.get('c')!;
    // Sizes and places are those of the layout, which starts on the right for `rtl`.
    const at = (dx: number, dy: number) =>
      colorAt(dir === 'rtl' ? width - x - dx : x + dx, y + dy).slice(0, 3);
    expect(at(60, 40)).toEqual([0, 0, 255]);
    expect(at(15, 15)).toEqual([0, 255, 0]);
    // Black is the initial color too, but must not turn into the color of the text.
    expect(at(3, 30)).toEqual([0, 0, 0]);
    // The shadow is below the card, and nowhere else.
    expect(at(20, 75)).toEqual([255, 0, 255]);
    expect(at(100, 75)).toEqual([255, 0, 255]);
    expect(at(60, -4)).toEqual([255, 255, 255]);
    expect(at(-4, 30)).toEqual([255, 255, 255]);
  });

  it('takes the background from the page, unless told otherwise', async () => {
    const corner = async (background?: string) =>
      (await colorsOf(await exportOrgChart(host.chart(), 'png', { background })))(-20, -20);
    expect(await corner()).toEqual([255, 255, 255, 255]);
    expect(await corner('rgb(1, 2, 3)')).toEqual([1, 2, 3, 255]);
    expect((await corner('transparent'))[3]).toBe(0);
    host.mode.set('dark');
    await settle();
    expect((await corner())[0]).toBeLessThan(60);
    fixture.nativeElement.style.background = 'rgb(9, 8, 7)';
    expect(await corner()).toEqual([9, 8, 7, 255]);
  });

  describe.each(['wood', 'marble', 'metal', 'leather'] as const)('the %s theme', (theme) => {
    it.each(['light', 'dark'] as const)('has a texture to read on in %s mode', async (mode) => {
      host.theme.set(theme);
      host.mode.set(mode);
      await settle();
      const { element } = host.chart();
      const textColors = ['.name', '.title'].map((selector) =>
        getComputedStyle(element.querySelector(selector)!)
          .color.match(/[\d.]+/g)!
          .map(Number),
      );
      // Leaves only the texture, however wide the text is in the fonts of this computer.
      element
        .querySelectorAll<HTMLElement>('ngx-org-default-card')
        .forEach((card) => (card.style.visibility = 'hidden'));
      const colorAt = await colorsOf(await exportOrgChart(host.chart(), 'png'));

      const colors = new Set<string>();
      let contrast = Infinity;
      for (const { x, y, width, height } of host.chart().layout().rects.values()) {
        for (let dx = 12; dx < width - 12; dx++) {
          for (let dy = 8; dy < height - 8; dy++) {
            const color = colorAt(x + dx, y + dy);
            colors.add(color.join());
            contrast = Math.min(contrast, ...textColors.map((text) => contrastOf(text, color)));
          }
        }
      }
      expect(colors.size).toBeGreaterThan(20);
      expect(contrast).toBeGreaterThan(4.5);
    });
  });

  it('has images in it, and initials for those it cannot read', async () => {
    const image = URL.createObjectURL(await redImage());
    const fetchFile = window.fetch;
    const requests: string[] = [];
    vi.spyOn(window, 'fetch').mockImplementation((url, init) => {
      requests.push(`${url}`);
      return `${url}`.endsWith('#blocked')
        ? Promise.reject(new TypeError('Failed to fetch'))
        : fetchFile(url, init);
    });
    host.nodes.set([
      { id: 'a', data: { name: 'Ada Lovelace', image } },
      { id: 'b', data: { name: 'Alan Turing', image } },
      { id: 'c', data: { name: 'Grace Hopper', image: `${image}#blocked` } },
    ]);
    await settle();
    await expect.poll(() => fixture.nativeElement.querySelectorAll('img').length).toBe(3);

    const blob = await exportOrgChart(host.chart(), 'png');
    expect(requests.sort()).toEqual([image, `${image}#blocked`]);
    const colorAt = await colorsOf(blob);
    const { rects } = host.chart().layout();
    for (const id of ['a', 'b']) {
      const { x, y, height } = rects.get(id)!;
      expect(colorAt(x + 33, y + height / 2).slice(0, 3)).toEqual([255, 0, 0]);
    }
    expect(await svgText()).toMatch(/>GH</);
  });

  it('has the fonts in it that cards use', async () => {
    const style = document.createElement('style');
    style.textContent = `
      @font-face { font-family: 'Test Font'; src: url('/test-font.woff2') format('woff2'); }
      @font-face { font-family: 'Other Font'; src: url('/other.woff2'); }`;
    document.head.append(style);
    const face = [...document.fonts].find(({ family }) => family.includes('Test Font'))!;
    vi.spyOn(face, 'status', 'get').mockReturnValue('loaded');
    vi.spyOn(document.fonts, Symbol.iterator).mockImplementation(() =>
      new Set([face])[Symbol.iterator](),
    );
    const fetched = vi
      .spyOn(window, 'fetch')
      .mockImplementation(async () => new Response(new Blob(['font'], { type: 'font/woff2' })));
    fixture.nativeElement.style.fontFamily = '"Test Font", sans-serif';
    const svg = await svgText();
    style.remove();
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([
      new URL('/test-font.woff2', document.baseURI).href,
    ]);
    expect(svg).toContain(`url("data:font/woff2;base64,${btoa('font')}")`);
  });

  it('writes a PDF that readers can open', async () => {
    const { width, height } = host.chart().layout();
    const blob = await exportOrgChart(host.chart(), 'pdf', { scale: 1, padding: 0 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // One character per byte, so that positions match.
    const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    const table = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    const offsets = [...text.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, at]) => +at);
    expect(offsets.length).toBe(5);
    offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj\n`)).toBe(true));

    const size = Number(/\/FlateDecode \/Length (\d+)/.exec(text)![1]);
    const start = text.indexOf('stream\n', offsets[4]) + 'stream\n'.length;
    expect(text.slice(start + size).startsWith('\nendstream')).toBe(true);
    const pixels = await new Response(
      new Blob([bytes.slice(start, start + size)])
        .stream()
        .pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer();
    expect(pixels.byteLength).toBe(Math.ceil(width) * Math.ceil(height) * 3);
  });

  it('downloads a file in the format of its name', async () => {
    const saved: { name: string; url: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, url: this.href });
    });
    await downloadOrgChart(host.chart(), 'team.svg');
    expect(saved.map(({ name }) => name)).toEqual(['team.svg']);
    expect((await (await fetch(saved[0].url)).blob()).type).toBe('image/svg+xml');
    await expect(downloadOrgChart(host.chart(), 'team.gif' as 'team.png')).rejects.toThrow(
      '"team.gif" has to end in',
    );
  });

  it('refuses an empty chart', async () => {
    host.nodes.set([]);
    await expect(exportOrgChart(host.chart(), 'png')).rejects.toThrow('no nodes to export');
  });

  it('handles 1,000 nodes, at a size the browser can draw', async () => {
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
    await settle();
    const start = performance.now();
    const image = await createImageBitmap(await exportOrgChart(host.chart(), 'png'));
    expect(performance.now() - start).toBeLessThan(10_000);
    expect(image.width).toBeLessThanOrEqual(16_384);
    expect(image.width).toBeGreaterThan(16_000);
  });
});
