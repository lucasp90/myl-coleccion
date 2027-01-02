import {
  costCurve,
  deckCover,
  deckKey,
  deckMissing,
  deckStatus,
  deckText,
  groupByType,
  inDeckLabel,
  parseDeckList,
  statusLabel,
  typeCounts,
} from '../deck';
import type { Printing } from '../matcher';

let nextId = 1;
const card = (p: Partial<Printing>) =>
  ({ id: nextId++, name: 'Anubis', block: 'PB', type: 'Aliado', editionTitle: 'Dominios de Ra', number: '1', ...p }) as Printing;

describe('deckKey', () => {
  it('junta impresiones del mismo bloque y nombre, y separa los bloques', () => {
    expect(deckKey(card({ editionTitle: 'Dominios de Ra' }))).toBe(deckKey(card({ editionTitle: 'Leyendas PB 4.0' })));
    expect(deckKey(card({ block: 'PB' }))).not.toBe(deckKey(card({ block: 'PE' })));
  });
});

describe('deckStatus', () => {
  const original = card({});
  const reprint = card({ editionTitle: 'Leyendas PB 4.0' });
  const otherBlock = card({ block: 'PE' });

  it('cuenta copias de cualquier impresión del bloque que no estén ofrecidas', () => {
    const status = deckStatus(
      [{ printing: original, quantity: 3 }],
      [
        { printing: original, quantity: 1, for_trade: 0 },
        { printing: reprint, quantity: 2, for_trade: 1 },
        { printing: otherBlock, quantity: 5, for_trade: 0 },
      ],
    );
    expect(status.get(deckKey(original))).toEqual({ need: 3, have: 2, offered: 1, missing: 1 });
    expect(deckMissing(status)).toBe(1);
  });

  it('suma lo que pide el mazo si lleva dos impresiones de la misma carta', () => {
    const status = deckStatus(
      [
        { printing: original, quantity: 1 },
        { printing: reprint, quantity: 2 },
      ],
      [{ printing: original, quantity: 3, for_trade: 0 }],
    );
    expect(status.get(deckKey(original))).toEqual({ need: 3, have: 3, offered: 0, missing: 0 });
  });

  it('no cuenta más ofrecidas que copias', () => {
    const status = deckStatus([{ printing: original, quantity: 1 }], [{ printing: original, quantity: 1, for_trade: 4 }]);
    expect(status.get(deckKey(original))).toEqual({ need: 1, have: 0, offered: 1, missing: 1 });
  });
});

describe('statusLabel', () => {
  it('muestra lo que tengo o lo que falta, y las ofrecidas aparte', () => {
    expect(statusLabel({ need: 3, have: 3, offered: 0, missing: 0 })).toBe('✓ Tenés 3');
    expect(statusLabel({ need: 3, have: 2, offered: 1, missing: 1 })).toBe('Falta 1 · 1 ofrecida');
    expect(statusLabel({ need: 3, have: 0, offered: 2, missing: 3 })).toBe('Faltan 3 · 2 ofrecidas');
  });
});

describe('groupByType / deckText', () => {
  it('agrupa por tipo en orden de mazo y cuenta las copias', () => {
    const items = [
      { printing: card({ name: 'Cetro de Ra', type: 'Arma', number: '88' }), quantity: 1 },
      { printing: card({ name: 'Osiris', number: '20' }), quantity: 2 },
      { printing: card({ name: 'Anubis', number: '12' }), quantity: 3 },
      { printing: card({ name: 'Oro', type: 'Oro', number: '50' }), quantity: 10 },
    ];
    expect(groupByType(items).map((g) => [g.type, g.count])).toEqual([
      ['Oro', 10],
      ['Aliado', 5],
      ['Arma', 1],
    ]);
    expect(deckText('Faraones', items)).toBe(
      [
        '*Faraones* · 16/50 cartas',
        '',
        '*Oro* (10)',
        '• 10x Oro (Dominios de Ra #50)',
        '',
        '*Aliado* (5)',
        '• 3x Anubis (Dominios de Ra #12)',
        '• 2x Osiris (Dominios de Ra #20)',
        '',
        '*Arma* (1)',
        '• 1x Cetro de Ra (Dominios de Ra #88)',
      ].join('\n'),
    );
  });
});

describe('parseDeckList', () => {
  const anubis = card({ name: 'Anubis', number: '12' });
  const anubis4 = card({ name: 'Anubis', editionTitle: 'Leyendas PB 4.0', number: '7' });
  const osiris = card({ name: 'Osiris', number: '20' });
  const ronin = card({ name: '47 Ronin', number: '30' });
  const texturizada = card({ name: 'Anubis carta texturizada', number: '12T' });
  const printings = [anubis, anubis4, osiris, ronin, texturizada];

  it('entiende los formatos habituales y suma las repetidas', () => {
    const { items, unknown } = parseDeckList('3 Anubis\n2x Osiris\nOsiris x1\n\nAnubis\nZeus', printings);
    expect(items).toEqual([
      { printing: anubis, quantity: 4 },
      { printing: osiris, quantity: 3 },
    ]);
    expect(unknown).toEqual(['Zeus']);
  });

  it('respeta la edición pegada aunque cambien mayúsculas o ceros', () => {
    const reto = card({ name: 'Anubis', number: '067', editionTitle: 'El Reto', block: 'PE' });
    const list = [anubis, reto];
    expect(parseDeckList('Anubis (el reto #67)', list).items).toEqual([{ printing: reto, quantity: 1 }]);
    expect(parseDeckList('Anubis (El Reto #999)', list).items).toEqual([{ printing: reto, quantity: 1 }]);
  });

  it('prefiere la referencia exacta y la edición más específica', () => {
    const e5 = card({ name: 'Gaitas', number: '005' });
    const e05 = card({ name: 'Gaitas', number: '05' });
    const original = card({ name: 'Gaitas', number: '1', editionTitle: 'Espada Sagrada' });
    const aniversario = card({ name: 'Gaitas', number: '2', editionTitle: 'Espada Sagrada Aniversario' });
    const list = [e5, e05, original, aniversario];
    expect(parseDeckList('Gaitas (Dominios de Ra #05)', list).items).toEqual([{ printing: e05, quantity: 1 }]);
    expect(parseDeckList('Gaitas (Espada Sagrada Aniversario #9)', list).items).toEqual([
      { printing: aniversario, quantity: 1 },
    ]);
  });

  it('con "carta texturizada" elige la texturizada', () => {
    expect(parseDeckList('2 Anubis carta texturizada', printings).items).toEqual([{ printing: texturizada, quantity: 2 }]);
  });

  it('no confunde un nombre que empieza con número con la cantidad', () => {
    expect(parseDeckList('47 Ronin\n2 47 Ronin\n47 Ronin x1', printings)).toEqual({
      items: [{ printing: ronin, quantity: 4 }],
      unknown: [],
    });
  });

  it('lee la lista que comparte la app, con la impresión exacta, e ignora los títulos', () => {
    const text = deckText('Faraones', [{ printing: anubis4, quantity: 2 }]);
    expect(parseDeckList(text, printings)).toEqual({ items: [{ printing: anubis4, quantity: 2 }], unknown: [] });
  });
});

describe('costCurve / typeCounts / deckCover', () => {
  const oro = card({ name: 'Oro', type: 'Oro', cost: 0 });
  const aliado = card({ name: 'Anubis', type: 'Aliado', cost: 2 });
  const caro = card({ name: 'Ra', type: 'Aliado', cost: 9 });
  const talisman = card({ name: 'Cetro', type: 'Talismán', cost: 1 });
  const sinCoste = card({ name: 'Rara', type: 'Arma', cost: null });
  const items = [
    { printing: oro, quantity: 15 },
    { printing: aliado, quantity: 3 },
    { printing: caro, quantity: 1 },
    { printing: talisman, quantity: 2 },
    { printing: sinCoste, quantity: 1 },
  ];

  it('cuenta copias por coste sin el Oro, con 6+ y las que no tienen coste aparte', () => {
    const { buckets, noCost } = costCurve(items);
    expect(buckets.map((b) => b.count)).toEqual([0, 2, 3, 0, 0, 0, 1]);
    expect(buckets[6].label).toBe('6+');
    expect(noCost).toBe(1);
  });

  it('cuenta copias por tipo en el orden de la lista', () => {
    expect(typeCounts(items)).toEqual([
      { type: 'Oro', count: 15 },
      { type: 'Aliado', count: 4 },
      { type: 'Talismán', count: 2 },
      { type: 'Arma', count: 1 },
    ]);
  });

  it('la portada solo vale si la carta sigue en el mazo', () => {
    expect(deckCover(aliado.id, items)).toBe(aliado);
    expect(deckCover(999999, items)).toBeNull();
    expect(deckCover(null, items)).toBeNull();
  });
});

describe('inDeckLabel', () => {
  it('cuenta las copias en el mazo de cualquier versión y separa las de esta', () => {
    const original = card({});
    const reprint = card({ editionTitle: 'Leyendas PB 4.0' });
    const otherBlock = card({ block: 'PE' });
    expect(inDeckLabel(original, [])).toBeNull();
    expect(inDeckLabel(original, [{ printing: original, quantity: 2 }])).toBe('2 en el mazo');
    expect(inDeckLabel(reprint, [{ printing: original, quantity: 2 }])).toBe('2 en el mazo (0 de esta versión)');
    expect(
      inDeckLabel(original, [
        { printing: original, quantity: 1 },
        { printing: reprint, quantity: 2 },
      ]),
    ).toBe('3 en el mazo (1 de esta versión)');
    expect(inDeckLabel(otherBlock, [{ printing: original, quantity: 2 }])).toBeNull();
  });
});
