import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Linking, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { CardRow, Stepper } from '../../../components/CardRow';
import { getPrinting } from '../../../lib/catalog';
import type { Printing } from '../../../lib/matcher';
import { fetchCollection, fetchWishlist, setWishlistQuantity, type WishlistRow } from '../../../lib/supabase';
import { colors } from '../../../lib/theme';
import { tradeckUrl } from '../../../lib/tradeck';

type Entry = WishlistRow & { printing: Printing; owned: number };

export default function WishlistScreen() {
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [wanted, collection] = await Promise.all([fetchWishlist(), fetchCollection()]);
      const owned = new Map(collection.map((r) => [r.printing_id, r.quantity]));
      setRows(
        wanted
          .map((r) => ({ ...r, printing: getPrinting(r.printing_id), owned: owned.get(r.printing_id) ?? 0 }))
          .filter((r): r is Entry => Boolean(r.printing))
          .sort((a, b) => a.printing.name.localeCompare(b.printing.name, 'es')),
      );
    } catch (e) {
      Alert.alert('No se pudieron cargar los deseados', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const total = useMemo(() => rows.reduce((n, r) => n + r.quantity, 0), [rows]);

  async function changeQty(entry: Entry, quantity: number) {
    const previous = rows;
    setRows((rs) => (quantity <= 0 ? rs.filter((r) => r !== entry) : rs.map((r) => (r === entry ? { ...r, quantity } : r))));
    try {
      await setWishlistQuantity(entry.printing_id, quantity);
    } catch (e) {
      setRows(previous);
      Alert.alert('No se pudo actualizar', (e as Error).message);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.totals}>
        {total} cartas buscadas · {rows.length} distintas
      </Text>
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.printing_id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : <Text style={styles.empty}>Agregá cartas desde Buscar tocando el corazón.</Text>
        }
        renderItem={({ item }) => (
          <CardRow
            printing={item.printing}
            onPress={() => {
              const url = tradeckUrl(item.printing);
              if (url) Linking.openURL(url);
            }}
            subtitle={item.owned ? `Ya tenés ${item.owned}` : undefined}
            right={<Stepper value={item.quantity} onChange={(q) => changeQty(item, q)} />}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, gap: 8, backgroundColor: colors.bg },
  totals: { color: colors.muted, textAlign: 'center' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
});
