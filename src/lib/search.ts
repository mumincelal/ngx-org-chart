import { OrgChartCardData, OrgChartNode } from './model';

/** Decides whether a node matches a search text. */
export type OrgChartSearchMatcher<T> = (node: OrgChartNode<T>, text: string) => boolean;

/** Matches when every word occurs in the name or title, whatever its case or accents. */
export function matchNameAndTitle(node: OrgChartNode<unknown>, text: string): boolean {
  const { name = '', title = '' } = (node.data ?? {}) as OrgChartCardData;
  const content = simplify(`${name} ${title}`);
  return simplify(text)
    .split(/\s+/)
    .every((word) => content.includes(word));
}

function simplify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      // The dotless i of Turkish is a letter of its own, so removing accents leaves it alone.
      .replaceAll('ı', 'i')
      .trim()
  );
}
