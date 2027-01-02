import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  costCurve, deckCover, deckKey, deckMissing, deckStatus, deckText, inDeckLabel, parseDeckList, searchPrintings, statusLabel, typeCounts,
} from '../deck.js';

let nextId = 1;
const ra = { title: 'Dominios de Ra', block: 'PB' };
const card = (p) => ({ id: nextId++, name: 'Anubis', type: 'Aliado', rarity: 'Real', number: '1', edition: ra, ...p });

describe('deckStatus', () => {
  const original = card({});
  const reprint = card({ edition: { title: 'Leyendas PB 4.0', block: 'PB' } });
  const otherBlock = card({ edition: { title: 'El Reto', block: 'PE' } });

  it('cuenta copias del mismo bloque en cualquier producto, sin las ofrecidas', () => {
    assert.equal(deckKey(original), deckKey(reprint));
    assert.notEqual(deckKey(original), deckKey(otherBlock));
    const status = deckStatus(
      [{ p: original, quantity: 3 }],
      [
        { p: original, quantity: 1, for_trade: 0 },
        { p: reprint, quantity: 2, for_trade: 1 },
        { p: otherBlock, quantity: 5, for_trade: 0 },
      ],
    );
    assert.deepEqual(status.get(deckKey(original)), { need: 3, have: 2, offered: 1, missing: 1 });
    assert.equal(deckMissing(status), 1);
    assert.equal(statusLabel(status.get(deckKey(original))), 'Falta 1 · 1 ofrecida');
  });
});

describe('deckText / parseDeckList', () => {
  const anubis = card({ name: 'Anubis', number: '12' });
  const anubis4 = card({ name: 'Anubis', number: '7', edition: { title: 'Leyendas PB 4.0', block: 'PB' } });
  const cetro = card({ name: 'Cetro de Ra', type: 'Arma', number: '88' });
  const ronin = card({ name: '47 Ronin', number: '30' });
  const texturizada = card({ name: 'Anubis carta texturizada', number: '12T' });
  const printings = [anubis, anubis4, cetro, ronin, texturizada];

  it('agrupa por tipo y vuelve a leer la misma impresión', () => {
    const items = [{ p: cetro, quantity: 1 }, { p: anubis4, quantity: 2 }];
    const text = deckText('Faraones', items);
    assert.equal(text, '*Faraones* · 3/50 cartas\n\n*Aliado* (2)\n• 2x Anubis (Leyendas PB 4.0 #7)\n\n*Arma* (1)\n• 1x Cetro de Ra (Dominios de Ra #88)');
    assert.deepEqual(parseDeckList(text, printings), { items: [{ p: anubis4, quantity: 2 }, { p: cetro, quantity: 1 }], unknown: [] });
  });

  it('entiende "3 Anubis", "Anubis x2" y marca las que no conoce', () => {
    assert.deepEqual(parseDeckList('3 Anubis\nanubis x2\nZeus', printings), { items: [{ p: anubis, quantity: 5 }], unknown: ['Zeus'] });
  });

  it('no confunde un nombre que empieza con número con la cantidad', () => {
    assert.deepEqual(parseDeckList('47 Ronin\n2 47 Ronin\n47 Ronin x1', printings), { items: [{ p: ronin, quantity: 4 }], unknown: [] });
  });

  it('respeta la edición pegada aunque cambien mayúsculas o ceros', () => {
    const reto = card({ name: 'Anubis', number: '067', edition: { title: 'El Reto', block: 'PE' } });
    const list = [anubis, reto];
    assert.deepEqual(parseDeckList('Anubis (el reto #67)', list).items, [{ p: reto, quantity: 1 }]);
    assert.deepEqual(parseDeckList('Anubis (El Reto #999)', list).items, [{ p: reto, quantity: 1 }]);
  });

  it('prefiere la referencia exacta y la edición más específica', () => {
    const e5 = card({ name: 'Gaitas', number: '005' });
    const e05 = card({ name: 'Gaitas', number: '05' });
    const original = card({ name: 'Gaitas', number: '1', edition: { title: 'Espada Sagrada', block: 'PB' } });
    const aniversario = card({ name: 'Gaitas', number: '2', edition: { title: 'Espada Sagrada Aniversario', block: 'PB' } });
    const list = [e5, e05, original, aniversario];
    assert.deepEqual(parseDeckList('Gaitas (Dominios de Ra #05)', list).items, [{ p: e05, quantity: 1 }]);
    assert.deepEqual(parseDeckList('Gaitas (Espada Sagrada Aniversario #9)', list).items, [{ p: aniversario, quantity: 1 }]);
  });

  it('con "carta texturizada" elige la texturizada', () => {
    assert.deepEqual(parseDeckList('2 Anubis carta texturizada', printings).items, [{ p: texturizada, quantity: 2 }]);
  });

  it('busca por nombre, primero las que empiezan con el texto', () => {
    assert.deepEqual(searchPrintings(printings, 'cetro').map((p) => p.id), [cetro.id]);
    assert.deepEqual(searchPrintings(printings, 'anu').map((p) => p.id), [anubis.id, anubis4.id, texturizada.id]);
  });
});

describe('costCurve / typeCounts / deckCover', () => {
  const oro = card({ name: 'Oro', type: 'Oro', cost: 0 });
  const aliado = card({ name: 'Anubis', type: 'Aliado', cost: 2 });
  const caro = card({ name: 'Ra', type: 'Aliado', cost: 9 });
  const sinCoste = card({ name: 'Rara', type: 'Arma', cost: null });
  const items = [
    { p: oro, quantity: 15 },
    { p: aliado, quantity: 3 },
    { p: caro, quantity: 1 },
    { p: sinCoste, quantity: 1 },
  ];

  it('cuenta copias por coste sin el Oro, con 6+ y las sin coste aparte', () => {
    const { buckets, noCost } = costCurve(items);
    assert.deepEqual(buckets.map((b) => b.count), [0, 0, 3, 0, 0, 0, 1]);
    assert.equal(noCost, 1);
  });

  it('cuenta copias por tipo', () => {
    assert.deepEqual(typeCounts(items), [
      { type: 'Oro', count: 15 }, { type: 'Aliado', count: 4 }, { type: 'Arma', count: 1 },
    ]);
  });

  it('la portada solo vale si la carta sigue en el mazo', () => {
    assert.equal(deckCover(aliado.id, items), aliado);
    assert.equal(deckCover(999999, items), null);
    assert.equal(deckCover(null, items), null);
  });
});

describe('inDeckLabel', () => {
  it('cuenta las copias en el mazo de cualquier versión y separa las de esta', () => {
    const original = card({});
    const reprint = card({ edition: { title: 'Leyendas PB 4.0', block: 'PB' } });
    const otherBlock = card({ edition: { title: 'El Reto', block: 'PE' } });
    assert.equal(inDeckLabel(original, []), null);
    assert.equal(inDeckLabel(original, [{ p: original, quantity: 2 }]), '2 en el mazo');
    assert.equal(inDeckLabel(reprint, [{ p: original, quantity: 2 }]), '2 en el mazo (0 de esta versión)');
    assert.equal(inDeckLabel(original, [{ p: original, quantity: 1 }, { p: reprint, quantity: 2 }]), '3 en el mazo (1 de esta versión)');
    assert.equal(inDeckLabel(otherBlock, [{ p: original, quantity: 2 }]), null);
  });
});
