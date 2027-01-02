import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createData } from '../data.js';

/** Cliente falso: anota cada llamada y responde con lo que devuelve `respond(table, calls)`. */
function fakeClient({ respond = () => ({ data: null, error: null }), session = { user: { id: 'yo' } } } = {}) {
  const calls = [];
  const sb = {
    calls,
    auth: {
      getSession: async () => ({ data: { session } }),
      signInWithPassword: async (creds) => {
        calls.push({ table: 'auth', op: 'signIn', args: [creds] });
        return creds.password === 'ok'
          ? { data: { session: { user: { id: 'yo', email: creds.email } } }, error: null }
          : { data: { session: null }, error: new Error('Invalid login credentials') };
      },
      signOut: async () => calls.push({ table: 'auth', op: 'signOut', args: [] }),
      onAuthStateChange: (cb) => {
        cb('SIGNED_IN', session);
        return { data: { subscription: { unsubscribe: () => calls.push({ table: 'auth', op: 'unsubscribe', args: [] }) } } };
      },
    },
    rpc: async (fn, args) => {
      calls.push({ table: 'rpc', op: fn, args: [args] });
      return respond('rpc', calls);
    },
    from(table) {
      const mine = [];
      const chain = {};
      for (const op of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'gt', 'in', 'range', 'order', 'single']) {
        chain[op] = (...args) => {
          const call = { table, op, args };
          calls.push(call);
          mine.push(call);
          return chain;
        };
      }
      chain.then = (resolve, reject) => Promise.resolve(respond(table, mine)).then(resolve, reject);
      return chain;
    },
  };
  return sb;
}

const ops = (sb, table) => sb.calls.filter((c) => c.table === table).map((c) => [c.op, ...c.args]);

test('fetchCollection pagina de a 1000 y filtra por el dueño de la sesión', async () => {
  const pages = [Array.from({ length: 1000 }, (_, i) => ({ printing_id: i })), [{ printing_id: 1000 }]];
  const sb = fakeClient({ respond: (table, mine) => ({ data: pages[mine.find((c) => c.op === 'range').args[0] / 1000], error: null }) });
  const rows = await createData(sb).fetchCollection();
  assert.equal(rows.length, 1001);
  const ranges = sb.calls.filter((c) => c.op === 'range').map((c) => c.args);
  assert.deepEqual(ranges, [[0, 999], [1000, 1999]]);
  assert.ok(sb.calls.some((c) => c.op === 'eq' && c.args[0] === 'owner' && c.args[1] === 'yo'));
});

test('los errores de la base se propagan', async () => {
  const sb = fakeClient({ respond: () => ({ data: null, error: new Error('permission denied') }) });
  await assert.rejects(createData(sb).fetchDecks(), /permission denied/);
  await assert.rejects(createData(sb).addToCollection([{ printing_id: 1, quantity: 1 }]), /permission denied/);
});

test('fetchPublicRows filtra por dueño solo si hay uno', async () => {
  const sb = fakeClient({ respond: () => ({ data: [{ printing_id: 1 }], error: null }) });
  const data = createData(sb);
  await data.fetchPublicRows('wishlist', 'printing_id, quantity');
  assert.ok(!sb.calls.some((c) => c.op === 'eq'));
  await data.fetchPublicRows('collection', 'printing_id', 'dueño');
  assert.deepEqual(sb.calls.filter((c) => c.op === 'eq').map((c) => c.args), [['owner', 'dueño']]);
});

test('createDeck devuelve el mazo vacío y solo manda formato y raza si hay', async () => {
  const sb = fakeClient({ respond: () => ({ data: { id: 5, name: 'Faraón' }, error: null }) });
  const data = createData(sb);
  assert.deepEqual(await data.createDeck('Faraón', { format_id: 'pb', race: null }), { id: 5, name: 'Faraón', deck_cards: [] });
  assert.deepEqual(ops(sb, 'decks')[0], ['insert', { name: 'Faraón', format_id: 'pb' }]);
});

test('offerAll agrupa por cantidad y no toca cartas cuya cantidad cambió', async () => {
  const sb = fakeClient();
  await createData(sb).offerAll([
    { printing_id: 1, quantity: 2 },
    { printing_id: 2, quantity: 2 },
    { printing_id: 3, quantity: 1 },
  ]);
  const updates = ops(sb, 'collection').filter(([op]) => op === 'update').map(([, patch]) => patch.for_trade);
  assert.deepEqual(updates, [2, 1]);
  assert.deepEqual(sb.calls.filter((c) => c.op === 'in').map((c) => c.args[1]), [[1, 2], [3]]);
  assert.deepEqual(sb.calls.filter((c) => c.op === 'eq' && c.args[0] === 'quantity').map((c) => c.args[1]), [2, 1]);
});

test('fetchReservationsWithPrice aplana el precio de la colección', async () => {
  const sb = fakeClient({
    respond: () => ({ data: [{ id: 1, printing_id: 9, person: 'Ana', quantity: 1, trade_id: null, collection: { price: 500 } }, { id: 2, printing_id: 8, person: 'Ana', quantity: 1, trade_id: null, collection: null }], error: null }),
  });
  const rows = await createData(sb).fetchReservationsWithPrice();
  assert.deepEqual(rows.map((r) => [r.id, r.price, 'collection' in r]), [[1, 500, false], [2, null, false]]);
});

test('fetchTrades convierte el dinero a número', async () => {
  const sb = fakeClient({ respond: () => ({ data: [{ id: 1, money: '-1500.00', trade_items: [] }], error: null }) });
  assert.equal((await createData(sb).fetchTrades())[0].money, -1500);
});

test('setTradeGet borra con 0, actualiza si existe e inserta si es nueva', async () => {
  const sb = fakeClient({ respond: () => ({ data: { id: 3, quantity: 2 }, error: null }) });
  const data = createData(sb);
  assert.equal(await data.setTradeGet(1, { id: 3 }, 9, 0), null);
  assert.deepEqual(await data.setTradeGet(1, { id: 3 }, 9, 2), { id: 3, quantity: 2 });
  assert.deepEqual(await data.setTradeGet(1, undefined, 9, 2), { id: 3, quantity: 2 });
  const main = ops(sb, 'trade_items').filter(([op]) => ['delete', 'update', 'insert'].includes(op));
  assert.deepEqual(main, [['delete'], ['update', { quantity: 2 }], ['insert', { trade_id: 1, printing_id: 9, quantity: 2 }]]);
});

test('setDeckCards guarda las cantidades y saca las que quedan en 0, sin tocar la colección', async () => {
  const sb = fakeClient();
  await createData(sb).setDeckCards(7, [{ printing_id: 1, quantity: 3 }, { printing_id: 2, quantity: 0 }]);
  assert.deepEqual(ops(sb, 'deck_cards'), [
    ['upsert', [{ deck_id: 7, printing_id: 1, quantity: 3 }], { onConflict: 'deck_id,printing_id' }],
    ['delete'],
    ['eq', 'deck_id', 7],
    ['in', 'printing_id', [2]],
  ]);
  assert.equal(ops(sb, 'collection').length, 0);
});

test('reserve solo manda el cambio si hay uno', async () => {
  const sb = fakeClient();
  const data = createData(sb);
  await data.reserve(9, 'Ana', 1);
  await data.reserve(9, 'Ana', 1, 4);
  assert.deepEqual(ops(sb, 'rpc').map(([, args]) => args.p_trade_id), [undefined, 4]);
});

test('sesión: entrar, salir y escuchar cambios', async () => {
  const sb = fakeClient();
  const data = createData(sb);
  assert.equal((await data.signIn('  yo@mail.com ', 'ok')).user.email, 'yo@mail.com');
  await assert.rejects(data.signIn('yo@mail.com', 'mal'), /Invalid login credentials/);
  assert.equal((await data.getSession()).user.id, 'yo');
  const seen = [];
  const stop = data.onSessionChange((s) => seen.push(s?.user.id));
  stop();
  await data.signOut();
  assert.deepEqual(seen, ['yo']);
  assert.deepEqual(ops(sb, 'auth').map(([op]) => op), ['signIn', 'signIn', 'unsubscribe', 'signOut']);
});
