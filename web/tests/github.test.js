import assert from 'node:assert/strict';
import { it } from 'node:test';

import { createRepo } from '../github.js';

/** GitHub de mentira: `conflicts` rechaza esa cantidad de pushes como si hubiera entrado otro commit. */
function fakeGitHub({ conflicts = 0 } = {}) {
  let head = 0;
  const calls = [];
  const fetchFn = async (url, { method, body, headers }) => {
    const path = url.split('/repos/o/r/')[1];
    calls.push({ method, path, body: body && JSON.parse(body), headers });
    const json = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
    if (path === 'git/ref/heads/main') return json({ object: { sha: `head${head}` } });
    if (path.startsWith('contents/')) return json({ version: path.split('ref=')[1] });
    if (method === 'PATCH' && conflicts-- > 0) {
      head++;
      return json({ message: 'Update is not a fast forward' }, 422);
    }
    return json({ sha: 'nuevo', tree: { sha: 'base' } });
  };
  return { calls, fetchFn };
}

it('si entró otro commit, rehace los archivos sobre lo último y no fuerza', async () => {
  const { calls, fetchFn } = fakeGitHub({ conflicts: 1 });
  const seen = [];
  await createRepo('o/r', 't', fetchFn).commit('Editar', async (read) => {
    seen.push((await read('a.json')).version);
    return [{ path: 'a.json', content: 'x' }];
  });
  assert.deepEqual(seen, ['head0', 'head1']);
  const commits = calls.filter((c) => c.path === 'git/commits');
  assert.deepEqual(commits.map((c) => c.body.parents), [['head0'], ['head1']]);
  assert.ok(calls.filter((c) => c.method === 'PATCH').every((c) => c.body.force === false));
  assert.equal(calls[0].headers.Authorization, 'Bearer t');
});

it('deja de reintentar si nunca puede guardar', async () => {
  const { fetchFn } = fakeGitHub({ conflicts: 99 });
  await assert.rejects(createRepo('o/r', 't', fetchFn).commit('x', async () => []), /422/);
});

it('explica un token sin permiso', async () => {
  const fetchFn = async () => ({ ok: false, status: 403, json: async () => ({}) });
  await assert.rejects(createRepo('o/r', 't', fetchFn).uploadBlob('AA=='), /Contents: Read and write/);
});

it('distingue el límite de pedidos de la falta de permiso', async () => {
  const fetchFn = async () => ({ ok: false, status: 403, json: async () => ({ message: 'API rate limit exceeded' }) });
  await assert.rejects(createRepo('o/r', '', fetchFn).listFiles('webp'), /limitó los pedidos/);
});
