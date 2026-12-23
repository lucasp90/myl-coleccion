import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardDetail, formatPrice, type CardDetailValue } from '../../components/CardDetail';
import { CardRow, Stepper } from '../../components/CardRow';
import { PrintingPicker } from '../../components/PrintingPicker';
import { getPrinting } from '../../lib/catalog';
import { normalize, type Printing } from '../../lib/matcher';
import { changePrinting, deleteRow, fetchCollection, supabase, updateRow, type CollectionRow } from '../../lib/supabase';
import { colors } from '../../lib/theme';

type Entry = CollectionRow & { printing: Printing };
type Sort = 'name' | 'priceDesc' | 'priceAsc';
type Only = 'unpriced' | 'reserved';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'name', label: 'Nombre' },
  { value: 'priceDesc', label: 'Mayor precio' },
  { value: 'priceAsc', label: 'Menor precio' },
];

const ONLY: { value: Only; label: string }[] = [
  { value: 'unpriced', label: 'Sin precio' },
  { value: 'reserved', label: 'Reservadas' },
];

// Si bajaste la cantidad con el stepper, no se puede ofrecer ni reservar más de lo que tenés.
const reservedOf = (r: CollectionRow) => Math.max(0, Math.min(r.reserved, r.for_trade, r.quantity));
const availableOf = (r: CollectionRow) => Math.max(0, Math.min(r.for_trade, r.quantity) - reservedOf(r));

/** Al bajar copias, las reservas que ya no alcanzan se borran (no vuelven solas al sumar copias). */
function dropReservations(r: CollectionRow, quantity: number): Partial<CollectionRow> {
  if (r.reserved <= quantity) return {};
  return { reserved: quantity, ...(quantity === 0 ? { reserved_for: null } : {}) };
}

/** "Para quién" puede traer varias personas separadas por coma (al juntar versiones). '' = sin nombre. */
const peopleOf = (r: CollectionRow) => {
  const names = (r.reserved_for ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return names.length ? names : [''];
};

type Person = { key: string; label: string; copies: number; total: number; unpriced: number };

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL;

export default function CollectionScreen() {
  const navigation = useNavigation();
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [only, setOnly] = useState<Only | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [moving, setMoving] = useState<Entry | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchCollection();
      const entries = data
        .map((r) => ({ ...r, printing: getPrinting(r.printing_id) }))
        .filter((r): r is Entry => Boolean(r.printing))
        .sort((a, b) => a.printing.name.localeCompare(b.printing.name, 'es'));
      setRows(entries);
    } catch (e) {
      Alert.alert('No se pudo cargar la colección', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const share = useCallback(() => {
    const cards = rows.reduce((n, r) => n + r.quantity, 0);
    const offered = rows.map((r) => ({ ...r, for_trade: availableOf(r) })).filter((r) => r.for_trade > 0);
    const MAX = 30;
    const lines = offered.slice(0, MAX).map((r) => {
      const p = r.printing;
      return `• ${p.name} (${p.editionTitle} #${p.number}) x${r.for_trade}${r.price != null ? ` — ${formatPrice(r.price)}` : ''}`;
    });
    if (offered.length > MAX) lines.push(`…y ${offered.length - MAX} más`);
    const message = [
      `Mi colección de Mitos y Leyendas: ${cards} cartas, ${rows.length} distintas.`,
      ...(lines.length ? ['', 'Ofrezco:', ...lines] : []),
      ...(WEB_URL ? ['', `Mirá la carpeta: ${WEB_URL}`, ...(offered.length ? [`Solo las que ofrezco: ${WEB_URL}?ofrece=1`] : [])] : []),
    ].join('\n');
    Share.share({ message });
  }, [rows]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 16, marginRight: 12 }}>
          <Pressable onPress={share} disabled={!rows.length}>
            <Text style={styles.link}>Compartir</Text>
          </Pressable>
          {WEB_URL ? (
            <Pressable onPress={() => Linking.openURL(WEB_URL)}>
              <Text style={styles.link}>Web</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => supabase.auth.signOut()}>
            <Text style={styles.link}>Salir</Text>
          </Pressable>
        </View>
      ),
    });
  }, [navigation, share, rows.length]);

  const people = useMemo(() => {
    const map = new Map<string, Person>();
    for (const r of rows) {
      const n = reservedOf(r);
      if (!n) continue;
      const seen = new Set<string>();
      for (const name of peopleOf(r)) {
        const key = normalize(name);
        if (seen.has(key)) continue;
        seen.add(key);
        const p = map.get(key) ?? { key, label: name || 'Sin nombre', copies: 0, total: 0, unpriced: 0 };
        p.copies += n;
        if (r.price != null) p.total += n * r.price;
        else p.unpriced += n;
        map.set(key, p);
      }
    }
    return [...map.values()].sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || a.label.localeCompare(b.label, 'es'));
  }, [rows]);

  const selectedPerson = only === 'reserved' ? people.find((p) => p.key === person) : undefined;

  const visible = useMemo(() => {
    const q = normalize(filter);
    const filtered = rows.filter(
      (r) =>
        (!q || normalize(`${r.printing.name} ${r.printing.editionTitle} ${r.printing.saga ?? ''}`).includes(q)) &&
        (only !== 'unpriced' || r.price == null) &&
        (only !== 'reserved' || reservedOf(r) > 0) &&
        (!selectedPerson || peopleOf(r).some((name) => normalize(name) === selectedPerson.key)),
    );
    if (sort === 'name') return filtered;
    const sign = sort === 'priceDesc' ? -1 : 1;
    // Las cartas sin precio van al final; `rows` ya viene por nombre y el sort es estable.
    return [...filtered].sort((a, b) =>
      a.price == null || b.price == null ? (a.price == null ? 1 : 0) - (b.price == null ? 1 : 0) : sign * (a.price - b.price),
    );
  }, [rows, filter, sort, only, selectedPerson]);

  function sharePerson(p: Person) {
    let total = 0;
    let unpriced = 0;
    const lines = visible.map((r) => {
      const n = reservedOf(r);
      if (r.price != null) total += n * r.price;
      else unpriced += n;
      return `• ${r.printing.name} (${r.printing.editionTitle} #${r.printing.number}) x${n}${r.price != null ? ` — ${formatPrice(r.price)}${n > 1 ? ' c/u' : ''}` : ''}`;
    });
    const message = [
      `Cartas reservadas${p.key ? ` para ${p.label}` : ''}:`,
      ...lines,
      ...(total ? ['', `Total: ${formatPrice(total)}${unpriced ? ` (+${unpriced} sin precio)` : ''}`] : []),
    ].join('\n');
    Share.share({ message });
  }

  const totals = useMemo(
    () => ({
      cards: rows.reduce((n, r) => n + r.quantity, 0),
      unique: rows.length,
      reserved: rows.reduce((n, r) => n + reservedOf(r), 0),
    }),
    [rows],
  );

  async function changeQty(entry: Entry, quantity: number) {
    const previous = rows;
    setRows((rs) =>
      quantity <= 0
        ? rs.filter((r) => r !== entry)
        : rs.map((r) => (r === entry ? { ...r, quantity, ...dropReservations(entry, quantity) } : r)),
    );
    try {
      if (quantity <= 0) await deleteRow(entry.printing_id);
      else await updateRow(entry.printing_id, { quantity, ...dropReservations(entry, quantity) });
    } catch (e) {
      setRows(previous);
      Alert.alert('No se pudo actualizar', (e as Error).message);
    }
  }

  const topPrices = useMemo(() => {
    const counts = new Map<number, number>();
    for (const r of rows) if (r.price != null) counts.set(r.price, (counts.get(r.price) ?? 0) + 1);
    return [...counts]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, 3)
      .map(([price]) => price);
  }, [rows]);

  async function saveDetail(entry: Entry, value: CardDetailValue) {
    setEditing(null);
    // Solo lo que cambió, para no pisar con datos viejos lo que otro dispositivo haya actualizado.
    const patch: Partial<CardDetailValue> = {};
    if (value.price !== entry.price) patch.price = value.price;
    if (value.for_trade !== entry.for_trade) patch.for_trade = value.for_trade;
    if (value.reserved !== entry.reserved) patch.reserved = value.reserved;
    if (value.reserved_for !== entry.reserved_for) patch.reserved_for = value.reserved_for;
    if (!Object.keys(patch).length) return;
    const previous = rows;
    setRows((rs) => rs.map((r) => (r === entry ? { ...r, ...patch } : r)));
    try {
      await updateRow(entry.printing_id, patch);
    } catch (e) {
      setRows(previous);
      Alert.alert('No se pudo actualizar', (e as Error).message);
    }
  }

  function pickVersion(entry: Entry, target: Printing) {
    setMoving(null);
    if (target.id === entry.printing_id) return;
    const move = async (quantity: number) => {
      try {
        await changePrinting(entry.printing_id, target.id, quantity);
      } catch (e) {
        Alert.alert('No se pudo cambiar la versión', (e as Error).message);
      }
      load();
    };
    const to = `${target.editionTitle} #${target.number}`;
    if (entry.quantity === 1) return move(1);
    Alert.alert('Cambiar versión', `¿Cuántas copias pasan a ${to}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Solo 1', onPress: () => move(1) },
      { text: `Todas (${entry.quantity})`, onPress: () => move(entry.quantity) },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.totals}>
        {totals.cards} cartas · {totals.unique} distintas
        {totals.reserved ? ` · ${totals.reserved} reservadas` : ''}
      </Text>
      <TextInput
        style={styles.input}
        placeholder="Filtrar por nombre, edición o producto…"
        placeholderTextColor={colors.muted}
        value={filter}
        onChangeText={setFilter}
      />
      <View style={styles.sorts}>
        {SORTS.map((o) => (
          <Pressable key={o.value} onPress={() => setSort(o.value)} style={[styles.sort, sort === o.value && styles.sortActive]}>
            <Text style={[styles.sortText, sort === o.value && styles.sortTextActive]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.sorts}>
        {ONLY.map((o) => (
          <Pressable
            key={o.value}
            onPress={() => setOnly(only === o.value ? null : o.value)}
            style={[styles.sort, only === o.value && styles.sortActive]}>
            <Text style={[styles.sortText, only === o.value && styles.sortTextActive]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>
      {only === 'reserved' && people.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.people} contentContainerStyle={styles.sorts}>
          {people.map((p) => (
            <Pressable
              key={p.key}
              onPress={() => setPerson(person === p.key ? null : p.key)}
              style={[styles.sort, person === p.key && styles.sortActive]}>
              <Text style={[styles.sortText, person === p.key && styles.sortTextActive]}>
                {p.label} ({p.copies})
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {selectedPerson ? (
        <View style={styles.personSummary}>
          <Text style={styles.totals}>
            {selectedPerson.copies} {selectedPerson.copies === 1 ? 'copia' : 'copias'}
            {selectedPerson.total ? ` · ${formatPrice(selectedPerson.total)}` : ''}
            {selectedPerson.unpriced ? ` · ${selectedPerson.unpriced} sin precio` : ''}
          </Text>
          <Pressable onPress={() => sharePerson(selectedPerson)}>
            <Text style={styles.link}>Enviar lista</Text>
          </Pressable>
        </View>
      ) : null}
      <FlatList
        data={visible}
        keyExtractor={(r) => String(r.printing_id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : (
            <Text style={styles.empty}>
              {rows.length ? 'Ninguna carta coincide con el filtro.' : 'Todavía no hay cartas. ¡Escaneá algunas!'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <CardRow
            printing={item.printing}
            onPress={() => setEditing(item)}
            subtitle={
              [
                item.for_trade ? `Ofrecida: ${item.for_trade}` : '',
                reservedOf(item)
                  ? `Reservada: ${reservedOf(item)}${item.reserved_for ? ` (${item.reserved_for})` : ''}`
                  : '',
                item.price != null ? formatPrice(item.price) : '',
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            right={<Stepper value={item.quantity} onChange={(q) => changeQty(item, q)} />}
          />
        )}
      />
      {editing ? (
        <CardDetail
          key={editing.printing_id}
          printing={editing.printing}
          quantity={editing.quantity}
          price={editing.price}
          forTrade={editing.for_trade}
          reserved={editing.reserved}
          reservedFor={editing.reserved_for}
          suggestedPrices={topPrices}
          onClose={() => setEditing(null)}
          onSave={(value) => saveDetail(editing, value)}
          onChangeVersion={() => {
            setEditing(null);
            setMoving(editing);
          }}
        />
      ) : null}
      <PrintingPicker
        current={moving?.printing ?? null}
        candidates={[]}
        onClose={() => setMoving(null)}
        onPick={(p) => moving && pickVersion(moving, p)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, gap: 8, backgroundColor: colors.bg },
  totals: { color: colors.muted, textAlign: 'center' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 16,
  },
  sorts: { flexDirection: 'row', gap: 8 },
  sort: { borderRadius: 16, borderWidth: 1, borderColor: colors.accent, paddingVertical: 6, paddingHorizontal: 12 },
  sortActive: { backgroundColor: colors.accent },
  sortText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  sortTextActive: { color: colors.bg },
  people: { flexGrow: 0 },
  personSummary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  link: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
