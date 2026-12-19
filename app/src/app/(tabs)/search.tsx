import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardRow } from '../../components/CardRow';
import { getMatcher } from '../../lib/catalog';
import { usePending } from '../../lib/pending';
import { addToWishlist, fetchWishlist, setWishlistQuantity } from '../../lib/supabase';
import { colors } from '../../lib/theme';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const { items, mode, add } = usePending();
  const results = useMemo(() => (query.trim().length >= 2 ? getMatcher().search(query, 60) : []), [query]);
  const pendingQty = useMemo(
    () => new Map(items.filter((i) => i.remove === (mode === 'remove')).map((i) => [i.printing.id, i.quantity])),
    [items, mode],
  );
  const [wished, setWished] = useState<Set<number>>(new Set());

  useFocusEffect(
    useCallback(() => {
      fetchWishlist()
        .then((rows) => setWished(new Set(rows.map((r) => r.printing_id))))
        .catch(() => {});
    }, []),
  );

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
      <TextInput
        style={styles.input}
        placeholder="Nombre de la carta…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
      />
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
  input: {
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
  addTxt: { color: colors.bg, fontWeight: '700' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
