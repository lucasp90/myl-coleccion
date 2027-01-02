import type { Printing } from '../matcher';
import { collectionStats, decksSummary } from '../stats';

let nextId = 1;
const card = (p: Partial<Printing>) =>
  ({ id: nextId++, name: 'Anubis', block: 'PB', type: 'Aliado', editionTitle: 'Dominios de Ra', number: '1', ...p }) as Printing;
const row = (printing: Printing, quantity: number, extra: { for_trade?: number; reserved?: number; price?: number | null } = {}) => ({
  printing,
  quantity,
  for_trade: 0,
  reserved: 0,
  price: null,
  ...extra,
});

describe('collectionStats', () => {
  it('sin cartas devuelve todo en cero', () => {
    expect(collectionStats([])).toEqual({ cards: 0, unique: 0, offered: 0, reserved: 0, value: 0, sagas: [], products: [] });
  });

  it('suma copias, ofrecidas, reservadas y valor, y agrupa por edición y producto', () => {
    const ra = card({ saga: 'Dominios de Ra', editionTitle: 'Dominios de Ra' });
    const es = card({ name: 'Excalibur', saga: 'Espada Sagrada', editionTitle: 'Espada Sagrada' });
    const sinSaga = card({ name: 'Ficha', saga: undefined, editionTitle: 'Promo' });
    const stats = collectionStats([
      row(ra, 3, { for_trade: 5, reserved: 9, price: 100 }),
      row(es, 2, { for_trade: 1, reserved: 1 }),
      row(sinSaga, 1),
    ]);
    expect(stats).toMatchObject({ cards: 6, unique: 3, offered: 4, reserved: 4, value: 300 });
    expect(stats.sagas).toEqual([
      ['Espada Sagrada', 2],
      ['Dominios de Ra', 3],
      ['Sin edición', 1],
    ]);
    expect(stats.products[0]).toEqual(['Dominios de Ra', 3]);
  });

  it('muestra solo los 5 productos con más copias', () => {
    const rows = [1, 2, 3, 4, 5, 6].map((n) => row(card({ editionTitle: `P${n}` }), n));
    expect(collectionStats(rows).products.map(([p]) => p)).toEqual(['P6', 'P5', 'P4', 'P3', 'P2']);
  });
});

describe('decksSummary', () => {
  const anubis = card({});
  const anubisReprint = card({ editionTitle: 'Leyendas PB 4.0' });
  const isis = card({ name: 'Isis' });
  const gold = card({ name: 'Oro', type: 'Oro' });

  it('sin mazos', () => {
    expect(decksSummary([], [])).toEqual({ decks: 0, complete: 0, legal: 0, withFormat: 0, missing: 0, formats: [] });
  });

  it('cuenta completos, legales y mazos por formato', () => {
    const summary = decksSummary(
      [
        { items: [{ printing: gold, quantity: 50 }], format: 'Racial Edición', legal: true },
        { items: [{ printing: isis, quantity: 3 }], format: 'Racial Edición', legal: false },
        { items: [{ printing: gold, quantity: 50 }], format: null, legal: null },
        { items: [], format: 'Libre', legal: false },
      ],
      null,
    );
    expect(summary).toMatchObject({ decks: 4, complete: 2, legal: 1, withFormat: 3, missing: null });
    expect(summary.formats).toEqual([
      ['Racial Edición', 2],
      ['Libre', 1],
      ['Sin formato', 1],
    ]);
  });

  it('las faltantes no se suman entre mazos: toma el mazo que más copias pide de cada carta', () => {
    const summary = decksSummary(
      [
        { items: [{ printing: anubis, quantity: 2 }, { printing: isis, quantity: 1 }], format: null, legal: null },
        { items: [{ printing: anubis, quantity: 1 }, { printing: anubisReprint, quantity: 2 }], format: null, legal: null },
      ],
      [
        { printing: anubisReprint, quantity: 2, for_trade: 0 },
        { printing: anubis, quantity: 1, for_trade: 1 },
      ],
    );
    // Anubis: el segundo mazo pide 3 y tenés 2 sin ofrecer → falta 1. Isis: falta 1.
    expect(summary.missing).toBe(2);
  });
});
