import { createDeck, setDeckCards, setDeckCover, setDeckFormat } from '../data';

const mockCalls: { table: string; op: string; args: unknown[] }[] = [];

jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() },
    from: (table: string) => {
      const chain: Record<string, (...args: unknown[]) => unknown> = {};
      for (const op of ['insert', 'select', 'single', 'upsert', 'delete', 'update', 'eq', 'in']) {
        chain[op] = (...args: unknown[]) => {
          mockCalls.push({ table, op, args });
          return chain;
        };
      }
      (chain as { then?: unknown }).then = (resolve: (v: { data: { id: number }; error: null }) => void) =>
        resolve({ data: { id: 42 }, error: null });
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

  it('la portada se guarda en el mazo, sin tocar sus cartas ni la colección', async () => {
    await setDeckCover(7, 12);
    await setDeckCover(7, null);
    expect(mockCalls).toEqual([
      { table: 'decks', op: 'update', args: [{ cover_printing_id: 12 }] },
      { table: 'decks', op: 'eq', args: ['id', 7] },
      { table: 'decks', op: 'update', args: [{ cover_printing_id: null }] },
      { table: 'decks', op: 'eq', args: ['id', 7] },
    ]);
  });

  it('guarda formato, raza y Oro Inicial en decks actualizando updated_at', async () => {
    await setDeckFormat(7, { format_id: 'pb-racial-edicion', race: 'Caballero', initial_gold_printing_id: 101 });
    expect(mockCalls[0].table).toBe('decks');
    expect(mockCalls[0].op).toBe('update');
    expect(mockCalls[0].args[0]).toMatchObject({
      format_id: 'pb-racial-edicion',
      race: 'Caballero',
      initial_gold_printing_id: 101,
    });
    expect(mockCalls[1]).toEqual({ table: 'decks', op: 'eq', args: ['id', 7] });
  });

  it('createDeck inserta nombre y opcionalmente format_id y race', async () => {
    const deck = await createDeck('Faraón · PB Edición', { format_id: 'pb-racial-edicion', race: 'Faraón' });
    expect(deck).toEqual({ id: 42, deck_cards: [] });
    expect(mockCalls[0]).toEqual({
      table: 'decks',
      op: 'insert',
      args: [{ name: 'Faraón · PB Edición', format_id: 'pb-racial-edicion', race: 'Faraón' }],
    });
  });
});
