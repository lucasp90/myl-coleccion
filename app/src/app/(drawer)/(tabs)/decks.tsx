import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { DeckCover } from '../../../components/DeckCover';
import { NewDeckModal, type NewDeckConfig } from '../../../components/NewDeckModal';
import { getBanlist, getFormats, getMatcher, getPrinting } from '../../../lib/catalog';
import { DECK_SIZE, deckCount, deckCover, deckMissing, deckStatus, type DeckItem, type OwnedRow } from '../../../lib/deck';
import { shortFormatName, validateDeck } from '../../../lib/deckFormat';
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
  const [creating, setCreating] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);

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

  const formats = getFormats();
  const matcher = getMatcher();
  const rules = { reworks: matcher.reworks, sagasByCardKey: matcher.sagasByCardKey };

  const open = (id: number, build?: boolean) =>
    router.navigate({
      pathname: '/deck',
      params: build ? { id: String(id), build: '1' } : { id: String(id) },
    });

  async function handleCreate(config: NewDeckConfig) {
    setCreating(true);
    try {
      const id = await createDeck(config.name, { format_id: config.formatId, race: config.race });
      setWizardOpen(false);
      open(id, true);
    } catch (e) {
      Alert.alert('No se pudo crear el mazo', (e as Error).message);
    } finally {
      setCreating(false);
    }
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={decks}
        keyExtractor={(d) => String(d.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.emptyBox}>
              <Text style={styles.empty}>Los mazos son listas de cartas: no cambian tu colección.</Text>
              <Pressable style={styles.emptyBtn} onPress={() => setWizardOpen(true)}>
                <Ionicons name="add" size={18} color={colors.bg} />
                <Text style={styles.emptyBtnTxt}>Crear primer mazo</Text>
              </Pressable>
            </View>
          )
        }
        renderItem={({ item }) => {
          const items = toItems(item);
          const count = deckCount(items);
          const missing = owned ? deckMissing(deckStatus(items, owned)) : 0;
          const format = item.format_id ? formats.find((f) => f.id === item.format_id) ?? null : null;
          const validation = format
            ? validateDeck(
                { items, race: item.race ?? null, initialGoldPrintingId: item.initial_gold_printing_id ?? null },
                format,
                getBanlist(format.banlistId),
                rules,
              )
            : null;
          return (
            <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.75 }]} onPress={() => open(item.id)}>
              <DeckCover printing={deckCover(item.cover_printing_id, items)} name={item.name} style={styles.cover} />
              <View style={styles.body}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                {format ? (
                  <View style={styles.tags}>
                    <Text style={styles.formatTag}>
                      {shortFormatName(format)}
                      {item.race ? ` · ${item.race}` : ''}
                    </Text>
                    {validation ? (
                      <Text style={[styles.legalTag, validation.legal ? styles.legalOk : styles.legalBad]}>
                        {validation.legal
                          ? '✓ Legal'
                          : `${validation.errors.length} ${validation.errors.length === 1 ? 'pendiente' : 'pendientes'}`}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                <Text style={styles.info}>
                  <Text style={[styles.count, count === DECK_SIZE && { color: colors.ok }]}>
                    {count}/{DECK_SIZE} cartas
                  </Text>
                  {owned && count ? (
                    <Text style={{ color: missing ? colors.danger : colors.ok }}>
                      {missing ? ` · faltan ${missing}` : ' · ✓ tenés todas'}
                    </Text>
                  ) : null}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </Pressable>
          );
        }}
      />

      <Pressable
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}
        onPress={() => setWizardOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Nuevo mazo"
      >
        <Ionicons name="add" size={22} color={colors.bg} />
        <Text style={styles.fabTxt}>Nuevo mazo</Text>
      </Pressable>

      {wizardOpen ? (
        <NewDeckModal
          formats={formats}
          creating={creating}
          onCreate={handleCreate}
          onClose={() => setWizardOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 10, gap: 10, paddingBottom: 88 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cover: { width: 58 },
  body: { flex: 1, gap: 5 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  formatTag: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: '#362717',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  legalTag: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  legalOk: { color: colors.ok, backgroundColor: '#192a19' },
  legalBad: { color: colors.danger, backgroundColor: '#2c1717' },
  info: { color: colors.muted, fontSize: 13 },
  count: { color: colors.muted, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  emptyBox: { alignItems: 'center', gap: 14, marginTop: 48, paddingHorizontal: 24 },
  empty: { color: colors.muted, textAlign: 'center', fontSize: 14 },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  emptyBtnTxt: { color: colors.bg, fontSize: 15, fontWeight: '700' },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 999,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fabTxt: { color: colors.bg, fontSize: 15, fontWeight: '700' },
});
