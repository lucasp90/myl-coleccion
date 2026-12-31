import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';

import { DECK_SIZE, deckCount } from '../../../lib/deck';
import { createDeck, fetchDecks, type Deck } from '../../../lib/supabase';
import { colors } from '../../../lib/theme';

export default function DecksScreen() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setDecks(await fetchDecks());
    } catch (e) {
      Alert.alert('No se pudieron cargar los mazos', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const open = (id: number) => router.navigate({ pathname: '/deck', params: { id: String(id) } });

  async function create() {
    const title = name.trim();
    if (!title) return;
    setCreating(true);
    try {
      const id = await createDeck(title);
      setName('');
      open(id);
    } catch (e) {
      Alert.alert('No se pudo crear el mazo', (e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.newRow}>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Nombre del mazo nuevo"
          placeholderTextColor={colors.muted}
          onSubmitEditing={create}
          returnKeyType="done"
        />
        <Pressable onPress={create} disabled={!name.trim() || creating} style={[styles.button, (!name.trim() || creating) && { opacity: 0.5 }]}>
          <Text style={styles.buttonTxt}>Crear</Text>
        </Pressable>
      </View>
      <FlatList
        data={decks}
        keyExtractor={(d) => String(d.id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : (
            <Text style={styles.empty}>Los mazos son listas de cartas: no cambian tu colección. Creá el primero arriba.</Text>
          )
        }
        renderItem={({ item }) => {
          const count = deckCount(item.deck_cards);
          return (
            <Pressable style={({ pressed }) => [styles.deck, pressed && { opacity: 0.7 }]} onPress={() => open(item.id)}>
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[styles.count, count === DECK_SIZE && { color: colors.ok }]}>
                {count}/{DECK_SIZE}
              </Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, gap: 8, backgroundColor: colors.bg },
  newRow: { flexDirection: 'row', gap: 8 },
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
  button: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, justifyContent: 'center' },
  buttonTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  deck: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { color: colors.text, fontSize: 17, fontWeight: '600', flex: 1 },
  count: { color: colors.muted, fontSize: 16, fontVariant: ['tabular-nums'] },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
});
