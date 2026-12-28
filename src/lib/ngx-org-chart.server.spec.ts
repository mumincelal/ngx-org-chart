// @vitest-environment node
import { ɵgetDOM as getDOM } from '@angular/common';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication, BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, renderApplication } from '@angular/platform-server';

import { NgxOrgChartMinimap } from '../../minimap';
import { NgxOrgChart } from './ngx-org-chart';

@Component({
  selector: 'ngx-org-test-root',
  imports: [NgxOrgChart, NgxOrgChartMinimap],
  template: `<ngx-org-chart
      #chart
      [nodes]="nodes"
      [cardSize]="{ width: 100, height: 40 }"
      [zoom]="0.5"
    /><ngx-org-chart-minimap [chart]="chart" />`,
})
class Root {
  readonly nodes = [
    {
      id: 'a',
      data: { name: 'Ada Lovelace' },
      children: [
        { id: 'b', data: { name: 'Alan Turing' } },
        { id: 'c', data: { name: 'Grace Hopper' } },
      ],
    },
  ];
}

describe('NgxOrgChart on the server', () => {
  // The test setup has registered Angular's browser adapter, which looks for a <base> element.
  // Nothing else of a browser exists here, so any use of the DOM by the chart fails the test.
  beforeEach(() => vi.spyOn(getDOM(), 'getBaseHref').mockReturnValue(null));
  afterEach(() => vi.restoreAllMocks());

  it('renders every card and connector at its assumed place', async () => {
    const html = await renderApplication(
      (context: BootstrapContext) =>
        bootstrapApplication(
          Root,
          { providers: [provideServerRendering(), provideZonelessChangeDetection()] },
          context,
        ),
      { document: '<ngx-org-test-root></ngx-org-test-root>', url: '/' },
    );

    for (const name of ['Ada Lovelace', 'Alan Turing', 'Grace Hopper']) {
      expect(html).toContain(name);
    }
    // 100 wide with a gap of 24: children at 0 and 124, their parent in between.
    expect(html).toMatch(/inset-inline-start:\s*62px;\s*top:\s*0px?/);
    expect(html).toMatch(/inset-inline-start:\s*124px;\s*top:\s*96px/);
    expect(html).toContain('M 112 40');
    expect(html).toContain('scale(0.5)');
    // The minimap has the same three cards, and nothing that depends on a screen.
    expect(html).toContain('M62 0h100v40h-100zM0 96h100v40h-100zM124 96h100v40h-100z');
    expect(html).not.toMatch(/<rect[^>]*class="view"/);
  });
});
