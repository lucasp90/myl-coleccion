import type { Printing } from '../matcher';
import { wantedCopies, wantedText } from '../wanted';

const printing = (name: string, number: string) => ({ name, number, editionTitle: 'Dominios de Ra' }) as Printing;

describe('wantedText', () => {
  it('lista cada carta con cantidad, edición y número, y suma las copias en el título', () => {
    const items = [
      { printing: printing('Anubis', '12'), quantity: 2 },
      { printing: printing('Cetro de Ra', '88'), quantity: 1 },
    ];
    expect(wantedCopies(items)).toBe(3);
    expect(wantedText('Busco', items)).toBe(
      ['*Busco* · 3 cartas', '', '• 2x Anubis (Dominios de Ra #12)', '• 1x Cetro de Ra (Dominios de Ra #88)'].join('\n'),
    );
  });

  it('usa singular con una sola copia', () => {
    expect(wantedText('Busco', [{ printing: printing('Anubis', '12'), quantity: 1 }])).toMatch(/^\*Busco\* · 1 carta\n/);
  });

  it('usa la frecuencia cuando la impresión no tiene número', () => {
    const promo = { name: 'Caja de Pandora', number: '', editionTitle: 'Juego Organizado PB', rarity: 'Promocional' } as Printing;
    expect(wantedText('Busco', [{ printing: promo, quantity: 1 }])).toContain('• 1x Caja de Pandora (Juego Organizado PB · Promocional)');
  });
});
