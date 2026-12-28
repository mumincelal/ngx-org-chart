import { initialsOf } from './initials';

describe('initialsOf', () => {
  it.each([
    ['Ada Lovelace', 'AL'],
    ['  maria   de la cruz ', 'MC'],
    ['Cher', 'C'],
    ['', ''],
    ['😀 Smile', '😀S'],
  ])('shortens "%s" to "%s"', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});
