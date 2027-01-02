import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addCard, addProduct, cardErrors, changedFields, editCard, filterCards, newCardId, serializeRows, uploadKey } from '../cards.js';

const ramses = { id: 5, number: '1', name: 'Ramses ll', type: 'Aliado', cost: 4, ability: 'x' };
const isis = { id: 6, number: '2', name: 'Isis', image: '' };

describe('editCard', () => {
  it('cambia solo los campos editados de esa carta y conserva id e imagen vacía', () => {
    const rows = editCard([ramses, isis], 5, { name: 'Ramses II', cost: null });
    assert.deepEqual(rows, [{ id: 5, number: '1', name: 'Ramses II', type: 'Aliado', ability: 'x' }, isis]);
    assert.equal(editCard([isis], 6, { name: 'Isis' })[0].image, '');
  });

  it('un coste 0 no se pierde', () => assert.equal(editCard([ramses], 5, { cost: 0 })[0].cost, 0));

  it('al corregir el número conserva el archivo de imagen', () => {
    const [once] = editCard([ramses], 5, { number: '7' });
    assert.equal(once.key, '1');
    assert.equal(editCard([once], 5, { number: '8' })[0].key, '1');
  });

  it('una imagen subida cambia el archivo y descarta la original', () => {
    const [c] = editCard([ramses], 5, {}, 'u5-abc');
    assert.deepEqual([c.key, c.image], ['u5-abc', '']);
    assert.notEqual(uploadKey(5, 1000), uploadKey(5, 2000));
  });

  it('ocultar y volver a mostrar, aunque otra carta haya tomado su archivo', () => {
    const [hidden] = editCard([ramses], 5, { hidden: true });
    assert.equal(hidden.hidden, true);
    assert.equal('hidden' in editCard([hidden], 5, { hidden: false })[0], false);
    assert.equal(editCard([hidden, { id: 9, number: '1', name: 'Otra' }], 5, { hidden: false })[0].key, 'p5');
  });

  it('avisa si la carta ya no está', () => assert.throws(() => editCard([isis], 5, {}), /ya no está/));
});

describe('addCard', () => {
  it('usa un archivo de imagen propio, no el del número', () => {
    assert.equal(addCard([ramses], 7, { name: 'Anubis', number: '3' }).at(-1).key, 'p7');
    assert.equal(addCard([ramses], 7, { name: 'Anubis', number: '3' }, 'u7-x').at(-1).key, 'u7-x');
  });

  it('rechaza la misma carta con el mismo número', () => assert.throws(() => addCard([isis], 7, { name: 'ísis', number: '2' }), /ya está/));

  it('los ids nuevos entran en int4 y no chocan con los importados', () => {
    assert.equal(newCardId(new Set(), () => 0), 1_500_000_000);
    assert.ok(newCardId(new Set(), () => 0.999999999) < 2 ** 31);
    const values = [0, 0.5];
    assert.equal(newCardId(new Set([1_500_000_000]), () => values.shift()), 1_800_000_000);
  });
});

it('addProduct usa ids desde 10000 y no repite nombres', () => {
  const { id, products } = addProduct([{ id: 21, title: 'Dominios de Ra', block: 'PB' }], { title: ' Kemet ', block: 'PB' });
  assert.equal(id, 10000);
  assert.deepEqual(products[1], { id: 10000, title: 'Kemet', block: 'PB' });
  assert.equal(addProduct(products, { title: 'Otro', block: 'PE' }).id, 10001);
  assert.throws(() => addProduct(products, { title: 'kemet', block: 'PB' }), /Ya hay/);
});

it('changedFields ignora vacíos equivalentes y detecta borrados', () => {
  assert.deepEqual(changedFields(ramses, { name: 'Ramses ll', race: '', cost: null, hidden: false }), { cost: null });
});

it('cardErrors pide nombre y números enteros', () => {
  assert.deepEqual(cardErrors({ name: 'Isis', cost: 0, damage: null }), []);
  assert.equal(cardErrors({ name: ' ', cost: 1.5, damage: NaN }).length, 3);
});

it('serializeRows escribe una carta por línea', () => assert.equal(serializeRows([{ id: 1 }, { id: 2 }]), '[\n{"id":1},\n{"id":2}\n]\n'));

it('filterCards combina filtros, sin imagen y ocultas', () => {
  const ra = { id: 21, block: 'PB' };
  const cards = [
    { id: 1, name: 'Faraón', number: '12', type: 'Aliado', saga: 'Dominios de Ra', edition: ra, file: '21/12' },
    { id: 2, name: 'Isis', number: '13', type: 'Aliado', saga: '', edition: { id: 9, block: 'PE' }, file: '9/13' },
    { id: 3, name: 'Falsa', number: '14', type: 'Oro', saga: '', edition: ra, file: '21/14', hidden: true },
  ];
  const ids = (f, files) => filterCards(cards, f, files).map((c) => c.id);
  assert.deepEqual(ids({}), [1, 2]);
  assert.deepEqual(ids({ q: 'faraon 12' }), [1]);
  assert.deepEqual(ids({ block: 'PE' }), [2]);
  assert.deepEqual(ids({ product: '21', saga: 'Dominios de Ra' }), [1]);
  assert.deepEqual(ids({ status: 'ocultas' }), [3]);
  assert.deepEqual(ids({ status: 'sin-imagen' }, new Set(['21/12'])), [2]);
});

it('filterCards encuentra cartas Halloween admitidas tanto por Halloween como por su edición racial', () => {
  const ed = { id: 145, block: 'PB' };
  const cards = [
    { id: 1, name: 'Fenex', number: '1', type: 'Aliado', saga: 'Halloween', sagas: ['Halloween', 'Espada Sagrada'], edition: ed, file: '145/1' },
    { id: 2, name: 'Renfield', number: '2', type: 'Aliado', saga: 'Halloween', sagas: ['Halloween'], edition: ed, file: '145/2' },
  ];
  assert.deepEqual(filterCards(cards, { saga: 'Halloween' }).map((c) => c.id), [1, 2]);
  assert.deepEqual(filterCards(cards, { saga: 'Espada Sagrada' }).map((c) => c.id), [1]);
});
