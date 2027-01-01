import assert from 'node:assert/strict';
import { it } from 'node:test';

import { CATALOG_URLS, expandCatalog, fetchCatalog } from '../catalog.js';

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
