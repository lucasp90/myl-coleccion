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

export async function fetchCollection(): Promise<CollectionRow[]> {
  const { data: auth } = await supabase.auth.getUser();
  const rows: CollectionRow[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('collection')
      .select('printing_id, quantity, for_trade, price, notes')
      .eq('owner', auth.user?.id ?? '')
      .gt('quantity', 0)
      .range(from, from + page - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < page) return rows;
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
