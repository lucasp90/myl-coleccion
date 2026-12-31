import { setDeckCards } from '../supabase';

const mockCalls: { table: string; op: string; args: unknown[] }[] = [];

jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() },
    from: (table: string) => {
      const chain: Record<string, (...args: unknown[]) => unknown> = {};
      for (const op of ['upsert', 'delete', 'eq', 'in']) {
        chain[op] = (...args: unknown[]) => {
          mockCalls.push({ table, op, args });
          return chain;
        };
      }
      (chain as { then?: unknown }).then = (resolve: (v: { error: null }) => void) => resolve({ error: null });
      return chain;
    },
  }),
}));

describe('setDeckCards', () => {
  beforeEach(() => (mockCalls.length = 0));

  it('guarda las cantidades positivas y saca las que quedan en 0, sin tocar la colección', async () => {
    await setDeckCards(7, [
      { printing_id: 1, quantity: 3 },
      { printing_id: 2, quantity: 0 },
    ]);
    expect(mockCalls.map((c) => c.table)).not.toContain('collection');
    expect(mockCalls).toEqual([
      { table: 'deck_cards', op: 'upsert', args: [[{ deck_id: 7, printing_id: 1, quantity: 3 }], { onConflict: 'deck_id,printing_id' }] },
      { table: 'deck_cards', op: 'delete', args: [] },
      { table: 'deck_cards', op: 'eq', args: ['deck_id', 7] },
      { table: 'deck_cards', op: 'in', args: ['printing_id', [2]] },
    ]);
  });
});
