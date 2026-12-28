import { Component, ErrorHandler, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { OrgChartChildrenLoader } from './children-loader';
import { OrgChartCardData, OrgChartMove, OrgChartMoveEvent, OrgChartNode } from './model';
import { NgxOrgChart } from './ngx-org-chart';
import { NgxOrgChartCard } from './ngx-org-chart-card';

type TestNode = OrgChartNode<OrgChartCardData>;

const node = (id: string, ...children: TestNode[]): TestNode => ({
  id,
  data: { name: id.toUpperCase() },
  ...(children.length > 0 && { children }),
});
const outline = (nodes: readonly TestNode[]): string =>
  nodes
    .map(({ id, children }) => (children?.length ? `${id}(${outline(children)})` : id))
    .join(' ');

@Component({
  imports: [NgxOrgChart, NgxOrgChartCard],
  template: `
    <ngx-org-chart
      movable
      [nodes]="nodes()"
      [(collapsedIds)]="collapsedIds"
      [canDrop]="canDrop"
      [loadChildren]="loadChildren()"
      (nodesChange)="onChange($event)"
      (nodeMove)="moves.push($event)"
    >
      @if (custom()) {
        <ng-template
          ngxOrgChartCard
          let-node
          let-add="add"
          let-update="update"
          let-remove="remove"
          let-move="move"
        >
          {{ node.data.name }}
          <button class="add" (click)="add({ id: node.id + '1', data: { name: 'New' } })">+</button>
          <button class="update" (click)="update({ name: 'Changed' })">u</button>
          <button class="remove" (click)="remove()">x</button>
          <button class="move" (click)="move()">m</button>
        </ng-template>
      }
    </ngx-org-chart>
  `,
})
class Host {
  readonly nodes = signal<TestNode[]>([node('a', node('b', node('c')), node('d')), node('e')]);
  readonly collapsedIds = signal<readonly string[]>([]);
  readonly custom = signal(false);
  readonly loadChildren = signal<OrgChartChildrenLoader<OrgChartCardData> | undefined>(undefined);
  readonly chart = viewChild.required<NgxOrgChart>(NgxOrgChart);
  readonly moves: OrgChartMoveEvent[] = [];
  allows: (move: OrgChartMove) => boolean = () => true;
  accepts = true;
  readonly canDrop = (move: OrgChartMove) => this.allows(move);
  onChange(nodes: TestNode[]): void {
    if (this.accepts) {
      this.nodes.set(nodes);
    }
  }
}

describe('Editing', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let chart: NgxOrgChart;
  const handleError = vi.fn();

  const element = (id: string) =>
    fixture.nativeElement.querySelector(`[data-node-id="${id}"]`) as HTMLElement;
  const status = () => fixture.nativeElement.querySelector('[role=status]').textContent.trim();
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.activeElement!.dispatchEvent(event);
    await fixture.whenStable();
  };
  const click = async (target: HTMLElement | null) => {
    target!.click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    handleError.mockClear();
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useValue: { handleError } }],
    });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    chart = host.chart();
  });

  describe('methods', () => {
    it('add, update, remove and move without changing the given nodes', async () => {
      const before = host.nodes();
      chart.addNode(node('x'), 'd');
      expect(outline(host.nodes())).toBe('a(b(c) d(x)) e');
      chart.updateNode('x', { name: 'Renamed' });
      chart.moveNode('x', null, 0);
      chart.removeNode('b');
      expect(outline(host.nodes())).toBe('x a(d) e');
      expect(outline(before)).toBe('a(b(c) d) e');
      await fixture.whenStable();
      expect(element('x').textContent).toContain('Renamed');
    });

    it('build on each other within one turn, but not on a rejected change', async () => {
      host.accepts = false;
      chart.addNode(node('x'), null);
      await fixture.whenStable();
      expect(element('x')).toBeNull();
      host.accepts = true;
      chart.addNode(node('y'), null);
      chart.addNode(node('z'), 'y');
      expect(outline(host.nodes())).toBe('a(b(c) d) e y(z)');
    });

    it('can focus a node that was just added below a collapsed one', async () => {
      host.collapsedIds.set(['a']);
      await fixture.whenStable();
      Element.prototype.scrollIntoView ??= () => undefined;
      chart.addNode(node('x'), 'b');
      expect(chart.focusNode('x')).toBe(true);
      await fixture.whenStable();
      expect(document.activeElement).toBe(element('x'));
    });

    it('report where a node came from and went', () => {
      chart.moveNode('b', 'e');
      expect(host.moves).toHaveLength(1);
      expect(host.moves[0]).toMatchObject({ index: 0, previousIndex: 0 });
      expect(host.moves[0].parent?.id).toBe('e');
      expect(host.moves[0].previousParent?.id).toBe('a');
      expect(outline(host.moves[0].nodes)).toBe('a(d) e(b(c))');
    });

    it('refuse impossible changes', () => {
      expect(() => chart.moveNode('a', 'c')).toThrow(/cannot be moved into itself/);
      expect(() => chart.addNode(node('b'), 'e')).toThrow(/"b" is used more than once/);
      expect(() => chart.removeNode('nobody')).toThrow(/no node "nobody"/);
      expect(outline(host.nodes())).toBe('a(b(c) d) e');
    });
  });

  it('gives card templates the same actions', async () => {
    host.custom.set(true);
    await fixture.whenStable();
    await click(element('e').querySelector('.add'));
    await click(element('d').querySelector('.update'));
    await click(element('b').querySelector('.remove'));
    expect(outline(host.nodes())).toBe('a(d) e(e1)');
    expect(element('d').textContent).toContain('Changed');
    await click(element('d').querySelector('.move'));
    await click(element('e'));
    expect(outline(host.nodes())).toBe('a e(e1 d)');
  });

  it('moves focus to the parent when the focused card removes itself', async () => {
    host.custom.set(true);
    await fixture.whenStable();
    const button = element('c').querySelector<HTMLElement>('.remove')!;
    button.focus();
    await click(button);
    expect(document.activeElement).toBe(element('b'));
  });

  it('keeps focus when the app moves the focused node', async () => {
    element('d').focus();
    host.nodes.set([node('e', node('d')), node('a', node('b', node('c')))]);
    await fixture.whenStable();
    expect(document.activeElement).toBe(element('d'));
  });

  describe('move mode', () => {
    it('moves a node with the keyboard, says so, and keeps it focused', async () => {
      element('b').focus();
      await press('m');
      expect(status()).toContain('Moving B');
      expect(element('b').classList).toContain('moving');
      expect(element('c').classList).toContain('moving');
      await press('End');
      expect(element('e').classList).toContain('drop-inside');
      await press('Enter');
      expect(outline(host.nodes())).toBe('a(d) e(b(c))');
      expect(status()).toBe('Moved B to E');
      expect(document.activeElement).toBe(element('b'));
    });

    it('keeps up with keys that come faster than the chart renders', async () => {
      element('b').focus();
      void press('m');
      void press('End');
      await fixture.whenStable();
      expect(document.activeElement).toBe(element('e'));
      await press('Enter');
      expect(outline(host.nodes())).toBe('a(d) e(b(c))');
    });

    it('is cancelled with Escape, which returns to the node', async () => {
      element('b').focus();
      await press('M', { shiftKey: true });
      await press('End');
      await press('Escape');
      expect(outline(host.nodes())).toBe('a(b(c) d) e');
      expect(document.activeElement).toBe(element('b'));
      expect(status()).toBe('Move cancelled');
      expect(element('b').classList).not.toContain('moving');
    });

    it('does not allow a node below itself, or what canDrop rejects', async () => {
      host.allows = ({ parent }) => parent?.id !== 'e';
      element('b').focus();
      await press('m');
      await press('ArrowDown');
      expect(document.activeElement).toBe(element('c'));
      expect(element('c').classList).not.toContain('drop-inside');
      await press('Enter');
      expect(status()).toBe('It cannot be moved here');
      await press('End');
      expect(status()).toContain('Moving B');
      await press('Enter');
      expect(status()).toBe('It cannot be moved here');
      expect(outline(host.nodes())).toBe('a(b(c) d) e');
    });

    it('expands a collapsed node that receives another', async () => {
      host.collapsedIds.set(['b']);
      await fixture.whenStable();
      chart.startMove('d');
      await fixture.whenStable();
      await click(element('b'));
      expect(host.collapsedIds()).toEqual([]);
      expect(outline(host.nodes())).toBe('a(b(c d)) e');
      expect(document.activeElement).toBe(element('d'));
    });

    it('understands the key on keyboards without Latin letters, and only on those', async () => {
      element('b').focus();
      await press(',', { code: 'KeyM' });
      expect(status()).toBe('');
      await press('ь', { code: 'KeyM' });
      expect(status()).toContain('Moving B');
    });
  });

  it('reorders siblings with Shift and an arrow key', async () => {
    element('b').focus();
    await press('ArrowRight', { shiftKey: true });
    expect(outline(host.nodes())).toBe('a(d b(c)) e');
    expect(document.activeElement).toBe(element('b'));
    await press('ArrowRight', { shiftKey: true });
    expect(status()).toBe('It cannot be moved here');
    await press('ArrowLeft', { shiftKey: true });
    expect(outline(host.nodes())).toBe('a(b(c) d) e');
  });

  describe('loading children', () => {
    let answers: Subject<TestNode[]>[];
    const toggle = (id: string) => element(id).querySelector<HTMLElement>('.toggle');

    beforeEach(async () => {
      answers = [];
      host.loadChildren.set(() => {
        const answer = new Subject<TestNode[]>();
        answers.push(answer);
        return answer;
      });
      // Many backends send an empty list for children they did not include.
      host.nodes.set([{ ...node('a'), children: [], hasChildren: true }, node('b')]);
      await fixture.whenStable();
    });

    it('asks once, shows progress and expands', async () => {
      expect(element('a').getAttribute('aria-expanded')).toBe('false');
      await click(toggle('a'));
      await click(toggle('a'));
      expect(answers).toHaveLength(1);
      expect(element('a').getAttribute('aria-busy')).toBe('true');
      expect(status()).toBe('Loading');

      answers[0].next([node('x'), node('y')]);
      await fixture.whenStable();
      expect(outline(host.nodes())).toBe('a(x y) b');
      expect(element('a').getAttribute('aria-expanded')).toBe('true');
      expect(element('a').hasAttribute('aria-busy')).toBe(false);
      await click(toggle('a'));
      await click(toggle('a'));
      expect(answers).toHaveLength(1);
    });

    it('can be retried after it failed', async () => {
      await click(toggle('a'));
      answers[0].error(new Error('offline'));
      await fixture.whenStable();
      expect(handleError).toHaveBeenCalledExactlyOnceWith(new Error('offline'));
      expect(status()).toBe('Loading failed');
      expect(toggle('a')!.getAttribute('aria-label')).toBe('Retry loading');
      await click(toggle('a'));
      answers[1].next([node('x')]);
      await fixture.whenStable();
      expect(outline(host.nodes())).toBe('a(x) b');
    });

    it('fails without breaking the chart when an id is already taken', async () => {
      await click(toggle('a'));
      answers[0].next([node('b')]);
      await fixture.whenStable();
      expect(handleError.mock.calls[0][0].message).toMatch(/"b" is used more than once/);
      expect(outline(host.nodes())).toBe('a b');
    });

    it('turns into a leaf when there are no children after all', async () => {
      await click(toggle('a'));
      answers[0].next([]);
      await fixture.whenStable();
      expect(toggle('a')).toBeNull();
      expect(element('a').hasAttribute('aria-expanded')).toBe(false);
    });

    it('ignores an answer for a node that is gone, and cancels when destroyed', async () => {
      await click(toggle('a'));
      host.nodes.set([node('b')]);
      await fixture.whenStable();
      answers[0].next([node('x')]);
      expect(outline(host.nodes())).toBe('b');
      host.nodes.set([{ ...node('a'), hasChildren: true }]);
      await fixture.whenStable();
      await click(toggle('a'));
      fixture.destroy();
      expect(answers[1].observed).toBe(false);
    });

    it('works with a promise and the keyboard', async () => {
      host.loadChildren.set(({ id }) => Promise.resolve([node(`${id}1`)]));
      await fixture.whenStable();
      element('a').focus();
      await press('ArrowDown');
      await fixture.whenStable();
      expect(outline(host.nodes())).toBe('a(a1) b');
      await press('ArrowDown');
      expect(document.activeElement).toBe(element('a1'));
    });

    it('does not accept other nodes before the children are known', async () => {
      expect(() => chart.addNode(node('x'), 'a')).toThrow(/not loaded/);
      element('b').focus();
      await press('m');
      await press('Home');
      await press('Enter');
      expect(status()).toBe('It cannot be moved here');
    });
  });
});
