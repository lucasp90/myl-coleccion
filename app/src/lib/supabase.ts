import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabaseConfigured = Boolean(url && key);

export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

export type CollectionRow = {
  printing_id: number;
  quantity: number;
  for_trade: number;
  price: number | null;
  notes: string | null;
  /** Copias ofrecidas apartadas para alguien (suma de `reservations`); no cuentan como disponibles. */
  reserved: number;
};

export async function addToCollection(items: { printing_id: number; quantity: number }[]) {
  const { error } = await supabase.rpc('add_to_collection', { items });
  if (error) throw error;
}

/** Resta del lote lo que haya; devuelve lo que no estaba en la colección. */
export async function removeFromCollection(
  items: { printing_id: number; quantity: number }[],
): Promise<{ printing_id: number; missing: number }[]> {
  const { data, error } = await supabase.rpc('remove_from_collection', { items });
  if (error) throw error;
  return data ?? [];
}

/** Pasa `quantity` copias de una impresión a otra de la colección. */
export async function changePrinting(fromId: number, toId: number, quantity: number) {
  const { error } = await supabase.rpc('change_printing', { from_id: fromId, to_id: toId, copies: quantity });
  if (error) throw error;
}

export async function fetchCollection(): Promise<CollectionRow[]> {
  const owner = await ownerId();
  const rows: CollectionRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('collection')
      .select('printing_id, quantity, for_trade, price, notes, reserved')
      .eq('owner', owner)
      .gt('quantity', 0)
      .range(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < page) break;
  }
  return rows;
}

export type Reservation = {
  id: number;
  printing_id: number;
  person: string;
  quantity: number;
  /** Si es parte de un cambio pendiente: las cartas que doy. */
  trade_id: number | null;
};

/** Solo el dueño ve sus reservas (RLS). */
export async function fetchReservations(): Promise<Reservation[]> {
  const { data, error } = await supabase
    .from('reservations')
    .select('id, printing_id, person, quantity, trade_id')
    .eq('owner', await ownerId())
    .order('created_at');
  if (error) throw error;
  return data ?? [];
}

/** Reservas con el precio que tiene la carta en la colección, en un solo pedido. */
export async function fetchReservationsWithPrice(): Promise<(Reservation & { price: number | null })[]> {
  const { data, error } = await supabase
    .from('reservations')
    .select('id, printing_id, person, quantity, trade_id, collection(price)')
    .eq('owner', await ownerId())
    .order('created_at');
  if (error) throw error;
  return (data ?? []).map(({ collection, ...r }) => ({
    ...r,
    price: (collection as unknown as { price: number | null } | null)?.price ?? null,
  }));
}

/** Aparta copias para una persona (o para un cambio pendiente); si hace falta, sube las ofrecidas. */
export async function reserve(printingId: number, person: string, quantity: number, tradeId?: number) {
  const { error } = await supabase.rpc('reserve', {
    p_printing_id: printingId,
    p_person: person,
    p_quantity: quantity,
    ...(tradeId != null ? { p_trade_id: tradeId } : {}),
  });
  if (error) throw error;
}

export async function releaseReservation(id: number) {
  const { error } = await supabase.from('reservations').delete().eq('id', id);
  if (error) throw error;
}

/** Borra la reserva y descuenta esas copias de la colección. */
export async function deliverReservation(id: number, quantity: number) {
  const { error } = await supabase.rpc('deliver_reservation', { p_id: id, p_quantity: quantity });
  if (error) throw error;
}

/** Ofrece todas las copias de esas cartas. Agrupa por cantidad para no hacer un pedido por carta. */
export async function offerAll(rows: Pick<CollectionRow, 'printing_id' | 'quantity'>[]) {
  const { data } = await supabase.auth.getSession();
  const byQuantity = new Map<number, number[]>();
  for (const r of rows) byQuantity.set(r.quantity, [...(byQuantity.get(r.quantity) ?? []), r.printing_id]);
  for (const [quantity, ids] of byQuantity) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase
        .from('collection')
        .update({ for_trade: quantity, updated_at: new Date().toISOString() })
        .eq('owner', data.session?.user.id ?? '')
        // Si la cantidad cambió en otro dispositivo, esa carta no se toca.
        .eq('quantity', quantity)
        .in('printing_id', ids.slice(i, i + 200));
      if (error) throw error;
    }
  }
}

/** Mismo precio a muchas cartas, en tandas para no hacer un pedido por carta. */
export async function setPrices(printingIds: number[], price: number | null) {
  const owner = await ownerId();
  for (let i = 0; i < printingIds.length; i += 200) {
    const { error } = await supabase
      .from('collection')
      .update({ price, updated_at: new Date().toISOString() })
      .eq('owner', owner)
      .in('printing_id', printingIds.slice(i, i + 200));
    if (error) throw error;
  }
}

export async function updateRow(printingId: number, patch: Partial<CollectionRow>) {
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('collection')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('owner', auth.user?.id ?? '')
    .eq('printing_id', printingId);
  if (error) throw error;
}

export async function deleteRow(printingId: number) {
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('collection')
    .delete()
    .eq('owner', auth.user?.id ?? '')
    .eq('printing_id', printingId);
  if (error) throw error;
}

export type WishlistRow = { printing_id: number; quantity: number; notes: string | null };

/** Sesión guardada en el celular: no consulta al servidor de auth (RLS igual filtra por dueño). */
async function ownerId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? '';
}

export async function fetchWishlist(): Promise<WishlistRow[]> {
  const owner = await ownerId();
  const rows: WishlistRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('wishlist')
      .select('printing_id, quantity, notes')
      .eq('owner', owner)
      .range(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < page) break;
  }
  return rows;
}

/** Agrega la impresión a deseados; si ya estaba, la deja como está. */
export async function addToWishlist(printingId: number) {
  const { error } = await supabase
    .from('wishlist')
    .upsert({ printing_id: printingId }, { onConflict: 'owner,printing_id', ignoreDuplicates: true });
  if (error) throw error;
}

export async function setWishlistQuantity(printingId: number, quantity: number) {
  const owner = await ownerId();
  const query =
    quantity > 0
      ? supabase.from('wishlist').update({ quantity })
      : supabase.from('wishlist').delete();
  const { error } = await query.eq('owner', owner).eq('printing_id', printingId);
  if (error) throw error;
}

export type TradeItem = { id: number; printing_id: number; direction: 'get' | 'give'; quantity: number };

/**
 * Cambio con otra persona. `money` > 0: me pagan; < 0: pago yo. Las cartas que doy de un cambio
 * pendiente son reservas con `trade_id`; al concretarlo pasan a `items` con `direction: 'give'`.
 */
export type Trade = {
  id: number;
  person: string;
  money: number;
  paid: boolean;
  created_at: string;
  done_at: string | null;
  trade_items: TradeItem[];
};

export async function fetchTrades(): Promise<Trade[]> {
  const { data, error } = await supabase
    .from('trades')
    .select('id, person, money, paid, created_at, done_at, trade_items(id, printing_id, direction, quantity)')
    .eq('owner', await ownerId())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((t) => ({ ...t, money: Number(t.money) }));
}

export async function createTrade(person: string): Promise<number> {
  const { data, error } = await supabase.from('trades').insert({ person }).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function updateTrade(id: number, patch: Partial<Pick<Trade, 'person' | 'money' | 'paid'>>) {
  const { error } = await supabase.from('trades').update(patch).eq('id', id);
  if (error) throw error;
}

/** Borra el cambio; si estaba pendiente, libera las cartas que iba a dar. */
export async function deleteTrade(id: number) {
  const { error } = await supabase.from('trades').delete().eq('id', id);
  if (error) throw error;
}

/** Fija cuántas copias de una carta recibo en el cambio (0 la quita). */
/** Devuelve la fila guardada, o null si se borró. */
export async function setTradeGet(
  tradeId: number,
  item: Pick<TradeItem, 'id'> | undefined,
  printingId: number,
  quantity: number,
): Promise<{ id: number; quantity: number } | null> {
  if (item && quantity <= 0) {
    const { error } = await supabase.from('trade_items').delete().eq('id', item.id);
    if (error) throw error;
    return null;
  }
  const { data, error } = item
    ? await supabase.from('trade_items').update({ quantity }).eq('id', item.id).select('id, quantity').single()
    : await supabase
        .from('trade_items')
        .insert({ trade_id: tradeId, printing_id: printingId, quantity })
        .select('id, quantity')
        .single();
  if (error) throw error;
  return data;
}

/** Entrega las cartas que doy y suma a la colección las que recibo (descontándolas de deseados). */
export async function completeTrade(id: number) {
  const { error } = await supabase.rpc('complete_trade', { p_id: id });
  if (error) throw error;
}

export type DeckCard = { printing_id: number; quantity: number };
export type Deck = {
  id: number;
  name: string;
  updated_at: string;
  cover_printing_id: number | null;
  format_id: string | null;
  race: string | null;
  initial_gold_printing_id: number | null;
  deck_cards: DeckCard[];
};

const DECK_SELECT =
  'id, name, updated_at, cover_printing_id, format_id, race, initial_gold_printing_id, deck_cards(printing_id, quantity)';

export async function fetchDecks(): Promise<Deck[]> {
  const { data, error } = await supabase
    .from('decks')
    .select(DECK_SELECT)
    .eq('owner', await ownerId())
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function fetchDeck(id: number): Promise<Deck> {
  const { data, error } = await supabase.from('decks').select(DECK_SELECT).eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function createDeck(
  name: string,
  config?: { format_id?: string | null; race?: string | null },
): Promise<number> {
  const row: { name: string; format_id?: string | null; race?: string | null } = { name };
  if (config?.format_id) row.format_id = config.format_id;
  if (config?.race) row.race = config.race;
  const { data, error } = await supabase.from('decks').insert(row).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function renameDeck(id: number, name: string) {
  const { error } = await supabase.from('decks').update({ name, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** Elige la carta de portada (o ninguna, con `null`). */
export async function setDeckCover(id: number, printingId: number | null) {
  const { error } = await supabase.from('decks').update({ cover_printing_id: printingId }).eq('id', id);
  if (error) throw error;
}

/** Configura formato, raza y/o Oro Inicial del mazo. */
export async function setDeckFormat(
  id: number,
  patch: { format_id?: string | null; race?: string | null; initial_gold_printing_id?: number | null },
) {
  const { error } = await supabase
    .from('decks')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteDeck(id: number) {
  const { error } = await supabase.from('decks').delete().eq('id', id);
  if (error) throw error;
}

/** Deja cada impresión con esa cantidad en el mazo; con 0 la saca. No toca la colección. */
export async function setDeckCards(deckId: number, cards: DeckCard[]) {
  const keep = cards.filter((c) => c.quantity > 0).map((c) => ({ deck_id: deckId, ...c }));
  const drop = cards.filter((c) => c.quantity <= 0).map((c) => c.printing_id);
  if (keep.length) {
    const { error } = await supabase.from('deck_cards').upsert(keep, { onConflict: 'deck_id,printing_id' });
    if (error) throw error;
  }
  if (drop.length) {
    const { error } = await supabase.from('deck_cards').delete().eq('deck_id', deckId).in('printing_id', drop);
    if (error) throw error;
  }
}
