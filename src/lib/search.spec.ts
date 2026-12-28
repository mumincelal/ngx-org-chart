import { matchNameAndTitle } from './search';

const matches = (name: string | undefined, title: string | undefined, text: string) =>
  matchNameAndTitle({ id: '1', data: { name, title } }, text);

describe('matchNameAndTitle', () => {
  it.each([
    ['Inês Carvalho', 'Data Scientist', 'ines'],
    ['Inês Carvalho', 'Data Scientist', 'INÊS'],
    ['Inês Carvalho', 'Data Scientist', '  scientist carv '],
    ['Işık Yılmaz', 'Müdür', 'isik mudur'],
    ['IŞIK YILMAZ', 'İnsan Kaynakları', 'ışık insan'],
  ])('finds "%s, %s" with "%s"', (name, title, text) => {
    expect(matches(name, title, text)).toBe(true);
  });

  it('needs every word', () => {
    expect(matches('Inês Carvalho', 'Data Scientist', 'ines engineer')).toBe(false);
  });

  it('copes with data it does not know', () => {
    expect(matches(undefined, undefined, 'a')).toBe(false);
    expect(matchNameAndTitle({ id: '1', data: null }, 'a')).toBe(false);
  });
});
