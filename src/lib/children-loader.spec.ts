import { of, Subject, throwError, EMPTY } from 'rxjs';

import { loadOnce } from './children-loader';

describe('loadOnce', () => {
  const run = (start: Parameters<typeof loadOnce<string>>[0]) => {
    const results: string[] = [];
    const cancel = loadOnce(
      start,
      (value) => results.push(value),
      (error) => results.push(`failed: ${(error as Error).message}`),
    );
    return { results, cancel };
  };

  it('takes a promise', async () => {
    const good = run(() => Promise.resolve('value'));
    const bad = run(() => Promise.reject(new Error('no')));
    await Promise.resolve();
    await Promise.resolve();
    expect([good.results, bad.results]).toEqual([['value'], ['failed: no']]);
  });

  it('takes the first value of an observable and unsubscribes', () => {
    const subject = new Subject<string>();
    const { results } = run(() => subject);
    subject.next('first');
    expect(subject.observed).toBe(false);
    expect(results).toEqual(['first']);
    expect(run(() => of('a', 'b')).results).toEqual(['a']);
  });

  it('reports every way to fail', () => {
    expect(run(() => throwError(() => new Error('no'))).results).toEqual(['failed: no']);
    expect(run(() => EMPTY).results[0]).toMatch(/completed without a value/);
    const thrown = run(() => {
      throw new Error('early');
    });
    expect(thrown.results).toEqual(['failed: early']);
  });

  it('reports nothing after it is cancelled', () => {
    const subject = new Subject<string>();
    const { results, cancel } = run(() => subject);
    cancel();
    subject.next('late');
    expect(subject.observed).toBe(false);
    expect(results).toEqual([]);
  });
});
