import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OrgChartCardData, OrgChartNode, OrgChartSelectionMode } from './model';
import { NgxOrgChart } from './ngx-org-chart';
import { NgxOrgChartCard } from './ngx-org-chart-card';

const NODES: OrgChartNode[] = [
  {
    id: 'ceo',
    data: { name: 'Ada Lovelace', title: 'CEO' },
    children: [
      {
        id: 'cto',
        data: { name: 'Alan Turing' },
        children: [{ id: 'dev', data: { name: 'Dev' } }],
      },
      { id: 'cfo', data: { name: 'Katherine Johnson' } },
    ],
  },
  { id: 'board', data: { name: 'Board' } },
];

@Component({
  imports: [NgxOrgChart],
  template: `
    <ngx-org-chart
      [nodes]="nodes()"
      [(collapsedIds)]="collapsedIds"
      [(selectedIds)]="selectedIds"
      [selectionMode]="mode()"
      (nodeClick)="clicked.push($event.id)"
    />
  `,
})
class Host {
  readonly nodes = signal<OrgChartNode<OrgChartCardData>[]>(NODES);
  readonly collapsedIds = signal<readonly string[]>([]);
  readonly selectedIds = signal<readonly string[]>([]);
  readonly mode = signal<OrgChartSelectionMode>('single');
  readonly clicked: string[] = [];
}

@Component({
  imports: [NgxOrgChart, NgxOrgChartCard],
  template: `
    <ngx-org-chart [nodes]="nodes">
      <ng-template
        [ngxOrgChartCard]="nodes"
        let-node
        let-level="level"
        let-collapsed="collapsed"
        let-toggle="toggle"
      >
        <!-- toFixed compiles only when the type of the data is known. -->
        <b>{{ node.data.budget.toFixed(1) }} at {{ level }} {{ collapsed ? 'closed' : 'open' }}</b>
        <button type="button" (click)="toggle()">Toggle</button>
      </ng-template>
    </ngx-org-chart>
  `,
})
class TemplateHost {
  readonly nodes: OrgChartNode<{ budget: number }>[] = [
    { id: 'a', data: { budget: 1 }, children: [{ id: 'b', data: { budget: 2 } }] },
  ];
}

@Component({
  imports: [NgxOrgChart, NgxOrgChartCard],
  template: `
    <ngx-org-chart [nodes]="nodes">
      <ng-template ngxOrgChartCard let-node>{{ node.data.name }}</ng-template>
    </ngx-org-chart>
  `,
})
class UntypedTemplateHost {
  readonly nodes = NODES;
}

describe('NgxOrgChart', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const node = (id: string) =>
    fixture.nativeElement.querySelector(`[data-node-id="${id}"]`) as HTMLElement;
  const ids = () =>
    Array.from<Element>(fixture.nativeElement.querySelectorAll('[role=treeitem]')).map((item) =>
      item.getAttribute('data-node-id'),
    );
  const press = async (id: string, key: string) => {
    node(id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
  };
  const click = async (element: HTMLElement) => {
    element.click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
  });

  it('describes the hierarchy to assistive technology', () => {
    expect(ids()).toEqual(['ceo', 'cto', 'dev', 'cfo', 'board']);
    const cfo = node('cfo');
    expect(cfo.getAttribute('aria-level')).toBe('2');
    expect(cfo.getAttribute('aria-posinset')).toBe('2');
    expect(cfo.getAttribute('aria-setsize')).toBe('2');
    expect(cfo.hasAttribute('aria-expanded')).toBe(false);
    expect(node('cto').getAttribute('aria-expanded')).toBe('true');
  });

  it('draws one connector for every node that has a parent', () => {
    const connectors = fixture.nativeElement.querySelectorAll('path.connector');
    expect(connectors.length).toBe(3);
  });

  it('turns every marker with its connector, so it stays attached in both directions', () => {
    const markers: Element[] = Array.from(fixture.nativeElement.querySelectorAll('marker'));
    expect(markers.map((marker) => marker.getAttribute('orient'))).toEqual(['auto', 'auto']);
  });

  it('collapses with the toggle button and reports it', async () => {
    await click(node('ceo').querySelector('button')!);
    expect(host.collapsedIds()).toEqual(['ceo']);
    expect(ids()).toEqual(['ceo', 'board']);
    expect(host.clicked).toEqual([]);
  });

  it('follows collapsed ids set from outside', async () => {
    host.collapsedIds.set(['cto', 'unknown']);
    await fixture.whenStable();
    expect(ids()).toEqual(['ceo', 'cto', 'cfo', 'board']);
  });

  it('selects one node at a time and emits the clicked node', async () => {
    await click(node('cto'));
    await click(node('cfo'));
    expect(host.selectedIds()).toEqual(['cfo']);
    expect(node('cfo').getAttribute('aria-selected')).toBe('true');
    expect(host.clicked).toEqual(['cto', 'cfo']);
  });

  it('adds and removes nodes in multiple mode', async () => {
    host.mode.set('multiple');
    await fixture.whenStable();
    await click(node('cto'));
    await click(node('cfo'));
    await click(node('cto'));
    expect(host.selectedIds()).toEqual(['cfo']);
  });

  it('only emits clicks when selection is off', async () => {
    host.mode.set('none');
    await fixture.whenStable();
    await click(node('cto'));
    expect(host.selectedIds()).toEqual([]);
    expect(host.clicked).toEqual(['cto']);
    expect(node('cto').hasAttribute('aria-selected')).toBe(false);
  });

  it('moves with the arrow keys and keeps a single tab stop', async () => {
    node('ceo').focus();
    await press('ceo', 'ArrowDown');
    expect(document.activeElement).toBe(node('cto'));
    await press('cto', 'ArrowRight');
    expect(document.activeElement).toBe(node('cfo'));
    await press('cfo', 'ArrowUp');
    expect(document.activeElement).toBe(node('ceo'));
    await press('ceo', 'End');
    expect(document.activeElement).toBe(node('board'));
    expect(fixture.nativeElement.querySelectorAll('[tabindex="0"]').length).toBe(1);
  });

  it('expands a collapsed node before moving into it', async () => {
    host.collapsedIds.set(['cto']);
    await fixture.whenStable();
    node('cto').focus();
    await press('cto', 'ArrowDown');
    expect(host.collapsedIds()).toEqual([]);
    expect(document.activeElement).toBe(node('cto'));
    await press('cto', '-');
    expect(host.collapsedIds()).toEqual(['cto']);
  });

  it('hands focus to the closest visible ancestor when the focused node is hidden', async () => {
    node('dev').focus();
    host.collapsedIds.set(['ceo']);
    await fixture.whenStable();
    expect(document.activeElement).toBe(node('ceo'));
  });

  it('hands focus to the former parent when the focused node is removed', async () => {
    node('dev').focus();
    host.nodes.set([{ ...NODES[0], children: [{ id: 'cto', data: { name: 'Alan Turing' } }] }]);
    await fixture.whenStable();
    expect(document.activeElement).toBe(node('cto'));
  });

  it('does not take focus back after it has left the chart', async () => {
    node('dev').focus();
    node('dev').blur();
    host.collapsedIds.set(['ceo']);
    await fixture.whenStable();
    expect(document.activeElement).toBe(document.body);
  });

  it('falls back to initials when the image fails', async () => {
    host.nodes.set([{ id: 'x', data: { name: 'Grace Hopper', image: 'missing.png' } }]);
    await fixture.whenStable();
    node('x').querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(node('x').querySelector('.avatar')!.getAttribute('data-initials')).toBe('GH');
  });

  it('searches hidden nodes too, and focuses a result', async () => {
    host.collapsedIds.set(['ceo']);
    await fixture.whenStable();
    const chart: NgxOrgChart = fixture.debugElement.children[0].componentInstance;
    expect(chart.search('turing').map(({ id }) => id)).toEqual(['cto']);
    expect(chart.search('  ')).toEqual([]);
    // Works without real layout as well, so apps can test it in jsdom.
    Element.prototype.scrollIntoView ??= () => undefined;
    chart.focusNode('dev');
    await fixture.whenStable();
    expect(document.activeElement).toBe(node('dev'));
  });

  it('renders nothing for no nodes', async () => {
    host.nodes.set([]);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role=tree]')).toBeNull();
  });
});

describe('NgxOrgChartCard', () => {
  it('renders a typed template with its context', async () => {
    const fixture = TestBed.createComponent(TemplateHost);
    await fixture.whenStable();
    const texts = () =>
      Array.from<Element>(fixture.nativeElement.querySelectorAll('b')).map((b) => b.textContent);
    expect(texts()).toEqual(['1.0 at 0 open', '2.0 at 1 open']);

    fixture.nativeElement.querySelector('[data-ngx-org-content] button').click();
    await fixture.whenStable();
    expect(texts()).toEqual(['1.0 at 0 closed']);
  });

  it('works without passing the nodes', async () => {
    const fixture = TestBed.createComponent(UntypedTemplateHost);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Katherine Johnson');
  });
});
