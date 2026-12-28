import { HierarchyEntry } from './hierarchy';
import { OrgChartDirection } from './model';

export type NavigationStep = 'parent' | 'child' | 'previous' | 'next' | 'first' | 'last';

const VERTICAL: Readonly<Record<string, NavigationStep>> = {
  ArrowUp: 'parent',
  ArrowDown: 'child',
  ArrowLeft: 'previous',
  ArrowRight: 'next',
};

const HORIZONTAL: Readonly<Record<string, NavigationStep>> = {
  ArrowLeft: 'parent',
  ArrowRight: 'child',
  ArrowUp: 'previous',
  ArrowDown: 'next',
};

const MIRRORED: Readonly<Record<string, string>> = {
  ArrowLeft: 'ArrowRight',
  ArrowRight: 'ArrowLeft',
};

/** Maps a key to a step, so that arrow keys follow what is seen on screen. */
export function stepForKey(
  pressed: string,
  direction: OrgChartDirection,
  isRightToLeft: boolean,
): NavigationStep | undefined {
  const key = isRightToLeft ? (MIRRORED[pressed] ?? pressed) : pressed;
  if (key === 'Home') {
    return 'first';
  }
  if (key === 'End') {
    return 'last';
  }
  return (direction === 'vertical' ? VERTICAL : HORIZONTAL)[key];
}

/** Finds the entry a step leads to, or `undefined` when there is nothing there. */
export function takeStep<T>(
  from: HierarchyEntry<T>,
  step: NavigationStep,
  visible: readonly HierarchyEntry<T>[],
): HierarchyEntry<T> | undefined {
  switch (step) {
    case 'parent':
      return from.parent ?? undefined;
    case 'child':
      return from.children[0];
    case 'previous':
      return from.siblings[from.position - 1];
    case 'next':
      return from.siblings[from.position + 1];
    case 'first':
      return visible[0];
    case 'last':
      return visible.at(-1);
  }
}
