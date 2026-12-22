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
  /** Copias ofrecidas que ya están apartadas para alguien; no cuentan como disponibles. */
  reserved: number;
  reserved_for: string | null;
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
  const { data: auth } = await supabase.auth.getUser();
  const rows: CollectionRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('collection')
      .select('printing_id, quantity, for_trade, price, notes, reserved')
      .eq('owner', auth.user?.id ?? '')
      .gt('quantity', 0)
      .range(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data ?? []).map((r) => ({ ...r, reserved_for: null })));
    if (!data || data.length < page) break;
  }
  // "reserved_for" no es legible por columna: solo el dueño lo ve, con my_reservations().
  const { data: reservations, error } = await supabase.rpc('my_reservations');
  if (error) throw error;
  const forWhom = new Map<number, string>(
    (reservations ?? []).map((r: { printing_id: number; reserved_for: string }) => [r.printing_id, r.reserved_for]),
  );
  return rows.map((r) => ({ ...r, reserved_for: forWhom.get(r.printing_id) ?? null }));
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

async function ownerId() {
  const { data: auth } = await supabase.auth.getUser();
  return auth.user?.id ?? '';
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
    rows.push(...(data ?? []).map((r) => ({ ...r, reserved_for: null })));
    if (!data || data.length < page) break;
  }
  // "reserved_for" no es legible por columna: solo el dueño lo ve, con my_reservations().
  const { data: reservations, error } = await supabase.rpc('my_reservations');
  if (error) throw error;
  const forWhom = new Map<number, string>(
    (reservations ?? []).map((r: { printing_id: number; reserved_for: string }) => [r.printing_id, r.reserved_for]),
  );
  return rows.map((r) => ({ ...r, reserved_for: forWhom.get(r.printing_id) ?? null }));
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
