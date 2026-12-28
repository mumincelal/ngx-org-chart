import { Directive, inject, input, TemplateRef } from '@angular/core';

import { OrgChartNode } from './model';

/** What a custom card template can use. */
export interface OrgChartCardContext<T> {
  /** The node, available as `let-node`. */
  $implicit: OrgChartNode<T>;
  /** Zero for a root. */
  level: number;
  selected: boolean;
  collapsed: boolean;
  /** Expands or collapses the node. */
  toggle: () => void;
  /** Adds a node below this one. */
  add: (node: OrgChartNode<T>, index?: number) => void;
  /** Replaces the data of this node. */
  update: (data: T) => void;
  /** Removes this node and everything below it. */
  remove: () => void;
  /** Lets the reader choose a new parent for this node with a click or the keyboard. */
  move: () => void;
}

/**
 * Replaces the default card.
 *
 * ```html
 * <ng-template [ngxOrgChartCard]="nodes" let-node>{{ node.data.name }}</ng-template>
 * ```
 *
 * Passing the nodes is optional. It only tells the compiler the type of `node.data`.
 */
@Directive({ selector: 'ng-template[ngxOrgChartCard]' })
// `any` is what a template gets when it does not pass its nodes, so that `node.data` stays usable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class NgxOrgChartCard<T = any> {
  readonly ngxOrgChartCard = input<readonly OrgChartNode<T>[] | ''>('');
  readonly template = inject<TemplateRef<OrgChartCardContext<T>>>(TemplateRef);

  static ngTemplateContextGuard<T>(
    _directive: NgxOrgChartCard<T>,
    _context: unknown,
  ): _context is OrgChartCardContext<T> {
    return true;
  }
}
