/** First letters of the first and last word, at most two, so they always fit the avatar. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  // Spreading keeps characters outside the basic plane in one piece.
  return picked
    .map((word) => [...word][0] ?? '')
    .join('')
    .toLocaleUpperCase();
}
