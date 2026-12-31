import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, BackHandler, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { CardRow, Stepper } from '../../../components/CardRow';
import { WantedShare } from '../../../components/WantedShare';
import { getPrinting } from '../../../lib/catalog';
import type { Printing } from '../../../lib/matcher';
import { fetchCollection, fetchWishlist, setWishlistQuantity, type WishlistRow } from '../../../lib/supabase';
import { colors } from '../../../lib/theme';
import { tradeckUrl } from '../../../lib/tradeck';

type Entry = WishlistRow & { printing: Printing; owned: number };

export default function WishlistScreen() {
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  /** `null`: no se está seleccionando. */
  const [selected, setSelected] = useState<Set<number> | null>(null);
  const [sharing, setSharing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!selected) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setSelected(null);
        return true;
      });
      return () => sub.remove();
    }, [selected]),
  );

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
  const chosen = useMemo(() => rows.filter((r) => selected?.has(r.printing_id)), [rows, selected]);

  function toggle(id: number) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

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
      {rows.length && !selected ? <Text style={styles.hint}>Mantené apretada una carta para elegir cuáles compartir.</Text> : null}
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
              if (selected) return toggle(item.printing_id);
              const url = tradeckUrl(item.printing);
              if (url) Linking.openURL(url);
            }}
            onLongPress={() => (selected ? toggle(item.printing_id) : setSelected(new Set([item.printing_id])))}
            selected={selected?.has(item.printing_id)}
            subtitle={item.owned ? `Ya tenés ${item.owned}` : undefined}
            right={
              selected ? (
                <Text style={styles.check}>{selected.has(item.printing_id) ? '✓' : ''}</Text>
              ) : (
                <Stepper value={item.quantity} onChange={(q) => changeQty(item, q)} />
              )
            }
          />
        )}
      />
      {selected ? (
        <View style={styles.selectBar}>
          <Text style={styles.selectCount}>
            {chosen.length} {chosen.length === 1 ? 'seleccionada' : 'seleccionadas'}
          </Text>
          <Pressable onPress={() => setSelected(new Set(rows.map((r) => r.printing_id)))} hitSlop={8}>
            <Text style={styles.link}>Todas</Text>
          </Pressable>
          <Pressable onPress={() => setSharing(true)} disabled={!chosen.length} hitSlop={8}>
            <Text style={[styles.link, !chosen.length && { opacity: 0.4 }]}>Compartir</Text>
          </Pressable>
          <Pressable onPress={() => setSelected(null)} hitSlop={8}>
            <Text style={styles.link}>Listo</Text>
          </Pressable>
        </View>
      ) : null}
      {sharing && chosen.length ? <WantedShare items={chosen} onClose={() => setSharing(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, gap: 8, backgroundColor: colors.bg },
  totals: { color: colors.muted, textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  link: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  check: { color: colors.accent, fontSize: 22, fontWeight: '700', width: 32, textAlign: 'center' },
  selectBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  selectCount: { color: colors.text, fontSize: 15, flex: 1 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
});
