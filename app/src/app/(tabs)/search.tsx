import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardRow } from '../../components/CardRow';
import { getMatcher } from '../../lib/catalog';
import { usePending } from '../../lib/pending';
import { colors } from '../../lib/theme';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const { items, add } = usePending();
  const results = useMemo(() => (query.trim().length >= 2 ? getMatcher().search(query, 60) : []), [query]);
  const pendingQty = useMemo(() => new Map(items.map((i) => [i.printing.id, i.quantity])), [items]);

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
              <Pressable style={styles.add} onPress={() => add(item)}>
                <Text style={styles.addTxt}>+1{pendingQty.get(item.id) ? ` (${pendingQty.get(item.id)})` : ''}</Text>
              </Pressable>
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
  add: { backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  addTxt: { color: colors.bg, fontWeight: '700' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
