import assert from 'node:assert/strict';
import { it } from 'node:test';

import { CATALOG_URLS, expandCatalog, fetchCatalog, matchesSaga, printingSagas } from '../catalog.js';

it('usa la copia de la web si falla la fuente', async () => {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return url === CATALOG_URLS[0] ? { ok: false, status: 404 } : { ok: true, json: async () => 'copia' };
  };
  assert.equal(await fetchCatalog(fetchFn), 'copia');
  assert.deepEqual(urls, CATALOG_URLS);
  await assert.rejects(fetchCatalog(async () => ({ ok: false, status: 500 })), /500/);
});

it('las ocultas quedan marcadas y la key define el archivo de imagen', () => {
  const { printings } = expandCatalog({
    editions: [[21, 'Dominios de Ra', 1, null, 'PB']], races: {}, rarities: {}, types: {}, sagas: {},
    printings: [[5, 21, '1', 'Anubis', null, null, null, 0, 3, 'a', 'b', '', 'u5-x']],
    hidden: [[6, 21, '2', 'Falsa', null, null, null, null, null, null, null]],
  });
  assert.equal(printings.get(5).file, '21/u5-x');
  assert.match(printings.get(5).thumb, /webp\/21\/u5-x\.webp$/);
  assert.deepEqual([printings.get(5).hidden, printings.get(6).hidden], [false, true]);
  assert.equal(printings.get(5).cost, 0);
});

it('expandCatalog suma ediciones raciales a impresiones Halloween admitidas sin quitarlas de Halloween', () => {
  const { printings } = expandCatalog({
    editions: [
      [19, 'Espada Sagrada', 1, null, 'PB'],
      [111, 'Drácula', 2, null, 'PB'],
      [145, 'Inferno', 1, null, 'PB'],
    ],
    races: {}, rarities: {}, types: {},
    sagas: { 'Espada Sagrada': [1], Halloween: [2, 3, 4] },
    banlists: {
      'pb-racial-edicion': { allowedExtra: { bySaga: { 'Espada Sagrada': ['PB|fenex'] } } },
    },
    printings: [
      [1, 19, '1', 'Capa de Invisibilidad', null, null, null, null, null, '', ''],
      [2, 111, '1', 'Capa de Invisibilidad', null, null, null, null, null, '', ''],
      [3, 145, '1', 'Fenex', null, null, null, null, null, '', ''],
      [4, 111, '2', 'Renfield', null, null, null, null, null, '', ''],
    ],
  });
  assert.deepEqual(printingSagas(printings.get(1)), ['Espada Sagrada']);
  assert.deepEqual(printingSagas(printings.get(2)), ['Halloween', 'Espada Sagrada']);
  assert.deepEqual(printingSagas(printings.get(3)), ['Halloween', 'Espada Sagrada']);
  assert.deepEqual(printingSagas(printings.get(4)), ['Halloween']);
  assert.equal(matchesSaga(printings.get(2), 'Espada Sagrada'), true);
  assert.equal(matchesSaga(printings.get(2), 'Halloween'), true);
  assert.equal(matchesSaga(printings.get(1), 'Halloween'), false);
  assert.equal(matchesSaga(printings.get(4), 'Espada Sagrada'), false);
  assert.equal(matchesSaga({ saga: 'Helénica' }, 'Helénica'), true);
});
