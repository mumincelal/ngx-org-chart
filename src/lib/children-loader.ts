import { OrgChartNode } from './model';

/** The part of an RxJS observable the chart needs, so that it does not depend on RxJS. */
interface ObservableLike<V> {
  subscribe(observer: {
    next: (value: V) => void;
    error: (error: unknown) => void;
    complete: () => void;
  }): { unsubscribe(): void };
}

/** Loads the children of a node. Return a promise or an observable, such as an HTTP request. */
export type OrgChartChildrenLoader<T> = (
  node: OrgChartNode<T>,
) => Promise<readonly OrgChartNode<T>[]> | ObservableLike<readonly OrgChartNode<T>[]>;

/** Takes the first value. Returns a function that cancels, after which nothing is reported. */
export function loadOnce<V>(
  start: () => Promise<V> | ObservableLike<V>,
  onLoaded: (value: V) => void,
  onFailed: (error: unknown) => void,
): () => void {
  let isDone = false;
  let subscription: { unsubscribe(): void } | undefined;
  const finish = (report: () => void) => {
    if (!isDone) {
      isDone = true;
      subscription?.unsubscribe();
      report();
    }
  };
  const loaded = (value: V) => finish(() => onLoaded(value));
  const failed = (error: unknown) => finish(() => onFailed(error));

  try {
    const source = start();
    if ('subscribe' in source) {
      subscription = source.subscribe({
        next: loaded,
        error: failed,
        complete: () => failed(new Error('ngx-org-chart: loadChildren completed without a value.')),
      });
      // It may have finished before there was a subscription to end.
      if (isDone) {
        subscription.unsubscribe();
      }
    } else {
      source.then(loaded, failed);
    }
  } catch (error) {
    failed(error);
  }

  return () => finish(() => undefined);
}
