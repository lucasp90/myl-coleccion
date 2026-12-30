import { parsePrice } from '../CardDetail';

describe('parsePrice', () => {
  it.each([
    ['2.000', 2000],
    ['2.000,50', 2000.5],
    ['$ 1500', 1500],
    ['2,5', 2.5],
  ])('%s → %d', (text, expected) => {
    expect(parsePrice(text)).toBe(expected);
  });

  it('devuelve null sin dígitos', () => {
    expect(parsePrice('gratis')).toBeNull();
  });
});
