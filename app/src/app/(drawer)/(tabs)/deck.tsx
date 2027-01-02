import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardPicker, type PickerOption } from '../../../components/CardPicker';
import { CardRow, Stepper } from '../../../components/CardRow';
import { DeckCover } from '../../../components/DeckCover';
import { DeckFormatBar } from '../../../components/DeckFormatBar';
import { DeckPaste } from '../../../components/DeckPaste';
import { DeckScanner } from '../../../components/DeckScanner';
import { DeckStats } from '../../../components/DeckStats';
import { WantedShare } from '../../../components/WantedShare';
import { getBanlist, getFormats, getMatcher, getPrinting } from '../../../lib/catalog';
import {
  DECK_SIZE,
  deckCount,
  deckCover,
  deckKey,
  deckMissing,
  deckStatus,
  deckText,
  groupByType,
  inDeckLabel,
  statusLabel,
  type DeckItem,
  type OwnedRow,
} from '../../../lib/deck';
import {
  copiesLeft,
  errorsForItem,
  filterPoolPrintings,
  legalPoolPrintings,
  maxCopiesForCard,
  nextFormatPatch,
  shortFormatName,
  validateDeck,
} from '../../../lib/deckFormat';
import type { Printing } from '../../../lib/matcher';
import {
  deleteDeck,
  fetchCollection,
  fetchDeck,
  renameDeck,
  setDeckCards,
  setDeckCover,
  setDeckFormat,
} from '../../../lib/data';
import { colors } from '../../../lib/theme';

type Sheet = 'search' | 'scan' | 'paste' | 'share';

const POOL_TYPES = ['Aliado', 'Talismán', 'Arma', 'Tótem', 'Oro'] as const;

export default function DeckScreen() {
  const { id: idParam, build } = useLocalSearchParams<{ id: string; build?: string }>();
  const id = Number(idParam);
  const navigation = useNavigation();
  const [name, setName] = useState('');
  const [draft, setDraft] = useState('');
  const [items, setItems] = useState<DeckItem[]>([]);
  const itemsRef = useRef<DeckItem[]>([]);
  const [owned, setOwned] = useState<OwnedRow[]>([]);
  const [cover, setCover] = useState<number | null>(null);
  const [formatId, setFormatId] = useState<string | null>(null);
  const [race, setRace] = useState<string | null>(null);
  const [initialGoldId, setInitialGoldId] = useState<number | null>(null);
  const [poolType, setPoolType] = useState<string | null>(null);
  const [ownedOnly, setOwnedOnly] = useState(false);
  /** La portada que ya se ve en la imagen para compartir. */
  const [sharedCover, setSharedCover] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  /** Mazo mostrado: al abrir otro, no se ve el anterior mientras carga. */
  const loaded = useRef<number | null>(null);
  /** Evita reabrir el selector al refrescar si vino desde "Crear y elegir cartas". */
  const autoOpenedFor = useRef<number | null>(null);
  /** El mazo de `id` ya cargó: antes no se puede agregar, porque se pisarían las cantidades guardadas. */
  const [ready, setReady] = useState(false);
  /** Guardados de a uno, en orden: el último cambio es el que queda. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const back = useCallback(() => router.navigate('/decks'), []);

  useEffect(() => {
    navigation.setOptions({
      title: name || 'Mazo',
      headerLeft: () => (
        <Pressable onPress={back} hitSlop={8} style={styles.back}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
      ),
    });
  }, [navigation, name, back]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back]),
  );

  const update = useCallback((next: DeckItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    if (loaded.current !== id) {
      loaded.current = id;
      update([]);
      setName('');
      setDraft('');
      setCover(null);
      setFormatId(null);
      setRace(null);
      setInitialGoldId(null);
      setPoolType(null);
      setOwnedOnly(false);
      setReady(false);
    }
    setLoading(true);
    try {
      const [deck, collection] = await Promise.all([fetchDeck(id), fetchCollection()]);
      setName(deck.name);
      setDraft(deck.name);
      setCover(deck.cover_printing_id);
      setFormatId(deck.format_id ?? null);
      setRace(deck.race ?? null);
      setInitialGoldId(deck.initial_gold_printing_id ?? null);
      update(
        deck.deck_cards
          .map((c) => ({ printing: getPrinting(c.printing_id), quantity: c.quantity }))
          .filter((i): i is DeckItem => Boolean(i.printing)),
      );
      setOwned(
        collection
          .map((r) => ({ printing: getPrinting(r.printing_id), quantity: r.quantity, for_trade: r.for_trade }))
          .filter((r): r is OwnedRow => Boolean(r.printing)),
      );
      setReady(true);
    } catch (e) {
      Alert.alert('No se pudo cargar el mazo', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [id, update]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    if (ready && build === '1' && id && autoOpenedFor.current !== id) {
      autoOpenedFor.current = id;
      setSheet('search');
    }
  }, [ready, build, id]);

  const count = deckCount(items);
  const status = useMemo(() => deckStatus(items, owned), [items, owned]);
  const missing = deckMissing(status);
  const formats = getFormats();
  const activeFormat = useMemo(() => formats.find((f) => f.id === formatId) ?? null, [formats, formatId]);
  const activeBanlist = useMemo(() => (activeFormat ? getBanlist(activeFormat.banlistId) : undefined), [activeFormat]);
  const validation = useMemo(() => {
    if (!activeFormat) return null;
    const m = getMatcher();
    return validateDeck(
      { items, race, initialGoldPrintingId: initialGoldId },
      activeFormat,
      activeBanlist,
      { reworks: m.reworks, sagasByCardKey: m.sagasByCardKey },
    );
  }, [activeFormat, activeBanlist, items, race, initialGoldId]);
  const sections = useMemo(
    () => groupByType(items).map((g) => ({ title: `${g.type} (${g.count})`, data: g.items })),
    [items],
  );
  /** Copias sin ofrecer de cada carta, para el buscador. */
  const haveByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of owned) {
      const key = deckKey(r.printing);
      map.set(key, (map.get(key) ?? 0) + Math.max(0, r.quantity - r.for_trade));
    }
    return map;
  }, [owned]);

  /** Deja esas impresiones con esas cantidades (0 = sacar). */
  const apply = useCallback(
    async (changes: DeckItem[]) => {
      const previous = itemsRef.current;
      const byId = new Map(previous.map((i) => [i.printing.id, i]));
      for (const c of changes) {
        if (c.quantity > 0) byId.set(c.printing.id, c);
        else byId.delete(c.printing.id);
      }
      update([...byId.values()]);
      const save = queue.current.then(() =>
        setDeckCards(
          id,
          changes.map((c) => ({ printing_id: c.printing.id, quantity: c.quantity })),
        ),
      );
      queue.current = save.catch(() => {});
      try {
        await save;
      } catch (e) {
        update(previous);
        throw e;
      }
    },
    [id, update],
  );

  const addCopies = useCallback(
    async (list: DeckItem[]) => {
      const current = itemsRef.current;
      const room = DECK_SIZE - deckCount(current);
      if (deckCount(list) > room) {
        throw new Error(room ? `Solo entran ${room} cartas más (máximo ${DECK_SIZE}).` : `El mazo ya tiene ${DECK_SIZE} cartas.`);
      }
      const have = new Map(current.map((i) => [i.printing.id, i.quantity]));
      await apply(list.map((i) => ({ printing: i.printing, quantity: (have.get(i.printing.id) ?? 0) + i.quantity })));
    },
    [apply],
  );

  /** Deja esa impresión con esa cantidad, sin pasar las 50 cartas. */
  const setCopies = useCallback(
    async (printing: Printing, quantity: number) => {
      const current = itemsRef.current;
      const now = current.find((i) => i.printing.id === printing.id)?.quantity ?? 0;
      if (quantity > now && deckCount(current) >= DECK_SIZE) throw new Error(`El mazo ya tiene ${DECK_SIZE} cartas.`);
      await apply([{ printing, quantity: Math.max(0, quantity) }]);
    },
    [apply],
  );

  function changeQty(printing: Printing, quantity: number) {
    const current = itemsRef.current.find((i) => i.printing.id === printing.id)?.quantity ?? 0;
    if (quantity > current && count >= DECK_SIZE) {
      Alert.alert('Mazo completo', `El mazo ya tiene ${DECK_SIZE} cartas.`);
      return;
    }
    apply([{ printing, quantity }]).catch((e) => Alert.alert('No se pudo actualizar', (e as Error).message));
  }

  const legalPool = useMemo(() => {
    if (!activeFormat) return null;
    const m = getMatcher();
    return legalPoolPrintings(m.printings, activeFormat, activeBanlist, race, {
      reworks: m.reworks,
      sagasByCardKey: m.sagasByCardKey,
    });
  }, [activeFormat, activeBanlist, race]);

  const search = useCallback(
    (query: string): PickerOption[] => {
      const countById = new Map(items.map((i) => [i.printing.id, i.quantity]));
      if (activeFormat && legalPool) {
        const filtered = filterPoolPrintings(legalPool, {
          type: poolType,
          query,
          ownedOnly,
          haveByKey,
        });
        return filtered.map((p) => {
          const have = haveByKey.get(deckKey(p)) ?? 0;
          const ownedTxt = have ? `Tenés ${have} sin ofrecer` : 'No la tenés';
          const costTxt = p.cost != null ? `Coste ${p.cost} · ` : '';
          const left = copiesLeft(p, items, activeFormat, activeBanlist, race);
          if (left <= 0) {
            const max = maxCopiesForCard(p, activeFormat, activeBanlist, race);
            return { printing: p, subtitle: `Ya tiene el máximo (${max}) en el mazo`, max: 0, count: countById.get(p.id) };
          }
          const inDeck = inDeckLabel(p, items);
          return { printing: p, subtitle: [inDeck, `${costTxt}${ownedTxt}`].filter(Boolean).join(' · '), max: left, count: countById.get(p.id) };
        });
      }
      if (query.trim().length < 2) return [];
      const m = getMatcher();
      return m.search(query, 60).map((p) => {
        const have = haveByKey.get(deckKey(p)) ?? 0;
        const ownedTxt = have ? `Tenés ${have} sin ofrecer` : 'No la tenés';
        return {
          printing: p,
          subtitle: [inDeckLabel(p, items), ownedTxt].filter(Boolean).join(' · '),
          count: countById.get(p.id),
        };
      });
    },
    [haveByKey, activeFormat, activeBanlist, race, items, legalPool, poolType, ownedOnly],
  );

  const coverPrinting = deckCover(cover, items);

  async function saveFormat(patch: {
    format_id?: string | null;
    race?: string | null;
    initial_gold_printing_id?: number | null;
  }) {
    const prev = { format_id: formatId, race, initial_gold_printing_id: initialGoldId };
    if ('format_id' in patch) setFormatId(patch.format_id ?? null);
    if ('race' in patch) setRace(patch.race ?? null);
    if ('initial_gold_printing_id' in patch) setInitialGoldId(patch.initial_gold_printing_id ?? null);
    const save = queue.current.then(() => setDeckFormat(id, patch));
    queue.current = save.catch(() => {});
    try {
      await save;
    } catch (e) {
      setFormatId(prev.format_id);
      setRace(prev.race);
      setInitialGoldId(prev.initial_gold_printing_id);
      Alert.alert('No se pudo guardar el formato', (e as Error).message);
    }
  }

  async function saveCover(printingId: number | null) {
    const previous = cover;
    setCover(printingId);
    const save = queue.current.then(() => setDeckCover(id, printingId));
    queue.current = save.catch(() => {});
    try {
      await save;
    } catch (e) {
      setCover(previous);
      Alert.alert('No se pudo cambiar la portada', (e as Error).message);
    }
  }

  function chooseCover(printing: Printing) {
    const isCover = coverPrinting?.id === printing.id;
    const isInitialGold = initialGoldId === printing.id;
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [
      { text: 'Cancelar', style: 'cancel' },
      isCover
        ? { text: 'Quitar portada', onPress: () => saveCover(null) }
        : { text: 'Usar como portada', onPress: () => saveCover(printing.id) },
    ];
    if (activeFormat && printing.basicGold) {
      buttons.push(
        isInitialGold
          ? { text: 'Quitar Oro Inicial', onPress: () => saveFormat({ initial_gold_printing_id: null }) }
          : { text: 'Usar como Oro Inicial', onPress: () => saveFormat({ initial_gold_printing_id: printing.id }) },
      );
    }
    Alert.alert(printing.name, undefined, buttons);
  }

  async function rename() {
    const next = draft.trim();
    if (!next || next === name) return setDraft(name);
    try {
      await renameDeck(id, next);
      setName(next);
    } catch (e) {
      setDraft(name);
      Alert.alert('No se pudo cambiar el nombre', (e as Error).message);
    }
  }

  function remove() {
    Alert.alert('Borrar mazo', `¿Borrar "${name}"? Tu colección no cambia.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDeck(id);
            back();
          } catch (e) {
            Alert.alert('No se pudo borrar', (e as Error).message);
          }
        },
      },
    ]);
  }

  const ordered = sections.flatMap((s) => s.data);

  return (
    <View style={styles.container}>
      <SectionList
        sections={sections}
        keyExtractor={(i) => String(i.printing.id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              onEndEditing={rename}
              placeholder="Nombre del mazo"
              placeholderTextColor={colors.muted}
            />
            <View style={styles.overview}>
              <DeckCover printing={coverPrinting} name={name || draft} style={styles.cover} />
              <DeckStats items={items} />
            </View>
            {count && !coverPrinting ? (
              <Text style={styles.hint}>Mantené apretada una carta para usarla como portada.</Text>
            ) : null}
            <Text style={styles.summary}>
              <Text style={[styles.count, count === DECK_SIZE && { color: colors.ok }]}>
                {count}/{DECK_SIZE}
              </Text>
              {count ? (
                <Text style={{ color: missing ? colors.danger : colors.ok }}>
                  {'  ·  '}
                  {missing ? `${missing === 1 ? 'Falta 1 carta' : `Faltan ${missing} cartas`}` : '✓ Tenés todas'}
                </Text>
              ) : null}
            </Text>
            <Text style={styles.hint}>Cuentan las copias de cualquier versión del mismo bloque que no ofrecés.</Text>
            <DeckFormatBar
              formats={formats}
              formatId={formatId}
              race={race}
              initialGoldId={initialGoldId}
              items={items}
              validation={validation}
              disabled={!ready}
              onSelectFormat={(nextId) =>
                saveFormat(nextFormatPatch({ race, initial_gold_printing_id: initialGoldId }, nextId, formats))
              }
              onSelectRace={(nextRace) => saveFormat({ race: nextRace })}
              onSelectInitialGold={(nextGold) => saveFormat({ initial_gold_printing_id: nextGold })}
            />
            <View style={styles.actions}>
              <Action icon="albums-outline" label={activeFormat ? 'Cartas' : 'Buscar'} onPress={() => setSheet('search')} disabled={!ready} />
              <Action icon="scan" label="Escanear" onPress={() => setSheet('scan')} disabled={!ready} />
              <Action icon="clipboard-outline" label="Pegar" onPress={() => setSheet('paste')} disabled={!ready} />
              <Action icon="share-social-outline" label="Compartir" onPress={() => setSheet('share')} disabled={!count} />
            </View>
          </View>
        }
        renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
        renderItem={({ item }) => {
          const s = status.get(deckKey(item.printing));
          const cardErrors = validation ? errorsForItem(item.printing, validation.errors) : [];
          const parts = [
            item.printing.id === initialGoldId ? 'Oro Inicial' : null,
            s ? statusLabel(s) : null,
            cardErrors[0] ?? null,
          ].filter(Boolean);
          return (
            <CardRow
              printing={item.printing}
              subtitle={parts.length ? parts.join(' · ') : undefined}
              danger={Boolean(s?.missing) || cardErrors.length > 0}
              onLongPress={() => chooseCover(item.printing)}
              right={<Stepper value={item.quantity} onChange={(q) => changeQty(item.printing, q)} />}
            />
          );
        }}
        ListEmptyComponent={
          loading ? undefined : <Text style={styles.empty}>Agregá cartas buscando, escaneando o pegando una lista.</Text>
        }
        ListFooterComponent={
          id ? (
            <Pressable onPress={remove} style={styles.delete} hitSlop={8}>
              <Text style={styles.deleteTxt}>Borrar mazo</Text>
            </Pressable>
          ) : undefined
        }
      />
      {sheet === 'search' ? (
        <CardPicker
          title={
            activeFormat
              ? `Cartas legales · ${shortFormatName(activeFormat)}${race ? ` (${race})` : ''}`
              : `Agregar a ${name || 'el mazo'}`
          }
          placeholder={activeFormat ? 'Filtrar por nombre, producto o número…' : 'Nombre, producto o número'}
          search={search}
          autoFocus={!activeFormat}
          header={
            activeFormat && legalPool ? (
              <View style={styles.poolBar}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.poolChips}>
                  <Pressable
                    onPress={() => setPoolType(null)}
                    style={[styles.poolChip, !poolType && styles.poolChipActive]}
                  >
                    <Text style={[styles.poolChipTxt, !poolType && styles.poolChipTxtActive]}>
                      Todas ({legalPool.length})
                    </Text>
                  </Pressable>
                  {POOL_TYPES.map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => setPoolType(poolType === t ? null : t)}
                      style={[styles.poolChip, poolType === t && styles.poolChipActive]}
                    >
                      <Text style={[styles.poolChipTxt, poolType === t && styles.poolChipTxtActive]}>{t}</Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => setOwnedOnly((v) => !v)}
                    style={[styles.poolChip, ownedOnly && styles.poolChipActive]}
                  >
                    <Text style={[styles.poolChipTxt, ownedOnly && styles.poolChipTxtActive]}>Solo las que tengo</Text>
                  </Pressable>
                </ScrollView>
              </View>
            ) : undefined
          }
          onSetQuantity={setCopies}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'scan' ? (
        <DeckScanner
          title={`${name || 'Mazo'} · ${count}/${DECK_SIZE}`}
          onAdd={(printing) => addCopies([{ printing, quantity: 1 }])}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'paste' ? <DeckPaste current={count} onAdd={addCopies} onClose={() => setSheet(null)} /> : null}
      {sheet === 'share' && count ? (
        <WantedShare
          items={ordered}
          heading="Compartir mazo"
          defaultTitle={name || 'Mazo'}
          text={(title) => deckText(title, items)}
          footer={`${count}/${DECK_SIZE} cartas`}
          header={
            <View style={styles.overview}>
              <DeckCover
                printing={coverPrinting}
                name={name}
                style={styles.cover}
                onSettled={() => setSharedCover(coverPrinting?.id ?? null)}
              />
              <DeckStats items={items} />
            </View>
          }
          headerReady={!coverPrinting || sharedCover === coverPrinting.id}
          onClose={() => {
            setSheet(null);
            setSharedCover(null);
          }}
        />
      ) : null}
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.action, disabled && { opacity: 0.4 }]}>
      <Ionicons name={icon} size={22} color={colors.accent} />
      <Text style={styles.actionTxt}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, backgroundColor: colors.bg },
  back: { paddingHorizontal: 16 },
  header: { gap: 8, marginBottom: 4 },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 18,
    fontWeight: '700',
  },
  overview: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  cover: { width: 110 },
  summary: { color: colors.text, fontSize: 16, textAlign: 'center' },
  count: { color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hint: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 6 },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  actionTxt: { color: colors.text, fontSize: 12 },
  section: { color: colors.accent, fontSize: 15, fontWeight: '700', marginTop: 8 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24, paddingHorizontal: 24 },
  delete: { alignSelf: 'center', marginTop: 24, padding: 8 },
  deleteTxt: { color: colors.danger, fontSize: 15 },
  poolBar: { gap: 4 },
  poolChips: { gap: 6, paddingVertical: 2 },
  poolChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  poolChipActive: { borderColor: colors.accent, backgroundColor: '#362717' },
  poolChipTxt: { color: colors.text, fontSize: 12 },
  poolChipTxtActive: { color: colors.accent, fontWeight: '700' },
});
