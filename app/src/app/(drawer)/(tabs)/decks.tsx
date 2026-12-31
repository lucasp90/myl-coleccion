import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';

import { DeckCover } from '../../../components/DeckCover';
import { getPrinting } from '../../../lib/catalog';
import { DECK_SIZE, deckCount, deckCover, deckMissing, deckStatus, type DeckItem, type OwnedRow } from '../../../lib/deck';
import { createDeck, fetchCollection, fetchDecks, type Deck } from '../../../lib/supabase';
import { colors } from '../../../lib/theme';

function toItems(deck: Deck): DeckItem[] {
  return deck.deck_cards
    .map((c) => ({ printing: getPrinting(c.printing_id), quantity: c.quantity }))
    .filter((i): i is DeckItem => Boolean(i.printing));
}

export default function DecksScreen() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [owned, setOwned] = useState<OwnedRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, collection] = await Promise.all([fetchDecks(), fetchCollection()]);
      setDecks(list);
      setOwned(
        collection
          .map((r) => ({ printing: getPrinting(r.printing_id), quantity: r.quantity, for_trade: r.for_trade }))
          .filter((r): r is OwnedRow => Boolean(r.printing)),
      );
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
        contentContainerStyle={{ gap: 8, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : (
            <Text style={styles.empty}>Los mazos son listas de cartas: no cambian tu colección. Creá el primero arriba.</Text>
          )
        }
        numColumns={2}
        columnWrapperStyle={{ gap: 8 }}
        renderItem={({ item }) => {
          const items = toItems(item);
          const count = deckCount(items);
          const missing = owned ? deckMissing(deckStatus(items, owned)) : 0;
          return (
            <Pressable style={({ pressed }) => [styles.deck, pressed && { opacity: 0.7 }]} onPress={() => open(item.id)}>
              <DeckCover printing={deckCover(item.cover_printing_id, items)} name={item.name} />
              <Text style={styles.name} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={styles.info}>
                <Text style={[styles.count, count === DECK_SIZE && { color: colors.ok }]}>
                  {count}/{DECK_SIZE}
                </Text>
                {owned && count ? (
                  <Text style={{ color: missing ? colors.danger : colors.ok }}>
                    {missing ? `  ·  faltan ${missing}` : '  ·  ✓'}
                  </Text>
                ) : null}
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
    flex: 1,
    maxWidth: '50%',
    gap: 6,
    padding: 8,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', minHeight: 40 },
  info: { color: colors.muted, fontSize: 14 },
  count: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
});
