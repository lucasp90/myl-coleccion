import { deckKey, deckMissing, deckStatus, deckText, groupByType, parseDeckList, statusLabel } from '../deck';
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
