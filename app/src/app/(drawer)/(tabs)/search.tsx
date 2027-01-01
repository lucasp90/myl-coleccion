import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardRow } from '../../../components/CardRow';
import { getMatcher, useCatalogVersion } from '../../../lib/catalog';
import { usePending } from '../../../lib/pending';
import { addToWishlist, fetchCollection, fetchWishlist, setWishlistQuantity } from '../../../lib/supabase';
import { colors } from '../../../lib/theme';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const { items, mode, add, save, saving } = usePending();
  const catalogVersion = useCatalogVersion();
  const results = useMemo(
    () => (query.trim().length >= 2 ? getMatcher().search(query, 100) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogVersion: getMatcher() devuelve otro catálogo
    [query, catalogVersion],
  );
  const [owned, setOwned] = useState<Map<number, number>>(new Map());
  const pending = items.reduce((n, i) => n + i.quantity, 0);
  const pendingQty = useMemo(
    () => new Map(items.filter((i) => i.remove === (mode === 'remove')).map((i) => [i.printing.id, i.quantity])),
    [items, mode],
  );
  const [wished, setWished] = useState<Set<number>>(new Set());

  const loadOwned = useCallback(() => {
    fetchCollection()
      .then((rows) => setOwned(new Map(rows.map((r) => [r.printing_id, r.quantity]))))
      .catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchWishlist()
        .then((rows) => setWished(new Set(rows.map((r) => r.printing_id))))
        .catch(() => {});
      loadOwned();
    }, [loadOwned]),
  );

  async function saveAll() {
    try {
      const summary = await save();
      if (summary === null) return;
      loadOwned();
      Alert.alert('Colección actualizada', summary);
    } catch (e) {
      Alert.alert('No se pudo guardar', (e as Error).message);
    }
  }

  async function toggleWish(id: number) {
    const had = wished.has(id);
    const flip = (prev: Set<number>) => {
      const next = new Set(prev);
      if (had) next.delete(id);
      else next.add(id);
      return next;
    };
    setWished(flip);
    try {
      if (had) await setWishlistQuantity(id, 0);
      else await addToWishlist(id);
    } catch (e) {
      setWished((prev) => {
        const next = new Set(prev);
        if (had) next.add(id);
        else next.delete(id);
        return next;
      });
      Alert.alert('No se pudo actualizar deseados', (e as Error).message);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.bar}>
        <TextInput
          style={styles.input}
          placeholder="Nombre, producto o número…"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
        {pending > 0 && (
          <Pressable style={styles.save} onPress={saveAll} disabled={saving} accessibilityLabel="Guardar pendientes">
            {saving ? <ActivityIndicator color={colors.bg} /> : <Text style={styles.addTxt}>Guardar ({pending})</Text>}
          </Pressable>
        )}
      </View>
      <FlatList
        data={results}
        keyExtractor={(p) => String(p.id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={styles.empty}>
            {query.trim().length >= 2 ? 'Sin resultados' : `Buscá entre ${getMatcher().printings.length.toLocaleString('es-AR')} cartas`}
          </Text>
        }
        renderItem={({ item }) => (
          <CardRow
            printing={item}
            subtitle={
              owned.get(item.id)
                ? [`Tenés ${owned.get(item.id)}`, item.type, item.race, item.rarity].filter(Boolean).join(' · ')
                : undefined
            }
            right={
              <View style={styles.actions}>
                <Pressable onPress={() => toggleWish(item.id)} hitSlop={8} accessibilityLabel="Deseados">
                  <Ionicons
                    name={wished.has(item.id) ? 'heart' : 'heart-outline'}
                    size={26}
                    color={wished.has(item.id) ? colors.danger : colors.muted}
                  />
                </Pressable>
                <Pressable style={[styles.add, mode === 'remove' && styles.remove]} onPress={() => add(item)}>
                  <Text style={styles.addTxt}>
                    {mode === 'remove' ? '−1' : '+1'}
                    {pendingQty.get(item.id) ? ` (${pendingQty.get(item.id)})` : ''}
                  </Text>
                </Pressable>
              </View>
            }
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, gap: 8, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 16,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  add: { backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  remove: { backgroundColor: colors.danger },
  save: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 12 },
  addTxt: { color: colors.bg, fontWeight: '700' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
