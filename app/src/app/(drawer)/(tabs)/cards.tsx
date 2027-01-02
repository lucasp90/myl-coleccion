import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, FlatList, Pressable, RefreshControl, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { CardDetail, formatPrice, type CardDetailValue } from '../../../components/CardDetail';
import { CardRow, Stepper } from '../../../components/CardRow';
import { LotBuilder } from '../../../components/LotBuilder';
import { PriceDialog } from '../../../components/PriceDialog';
import { PrintingPicker } from '../../../components/PrintingPicker';
import { getPrinting } from '../../../lib/catalog';
import { normalize, printingSagas, type Printing } from '../../../lib/matcher';
import {
  changePrinting,
  deleteRow,
  fetchCollection,
  fetchReservations,
  offerAll,
  setPrices,
  updateRow,
  type CollectionRow,
  type Reservation,
} from '../../../lib/data';
import { colors } from '../../../lib/theme';

type Entry = CollectionRow & { printing: Printing };
type Sort = 'name' | 'priceDesc' | 'priceAsc';
type Only = 'unpriced';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'name', label: 'Nombre' },
  { value: 'priceDesc', label: 'Mayor precio' },
  { value: 'priceAsc', label: 'Menor precio' },
];

const ONLY: { value: Only; label: string }[] = [
  { value: 'unpriced', label: 'Sin precio' },
];

// Si bajaste la cantidad con el stepper, no se puede ofrecer más de lo que tenés.
const reservedOf = (r: CollectionRow) => Math.max(0, Math.min(r.reserved, r.for_trade, r.quantity));
const availableOf = (r: CollectionRow) => Math.max(0, Math.min(r.for_trade, r.quantity) - reservedOf(r));

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL;

const back = () => router.navigate('/collection');

export default function CardsScreen() {
  const navigation = useNavigation();
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [only, setOnly] = useState<Only | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [moving, setMoving] = useState<Entry | null>(null);
  /** `null`: no se está seleccionando. Se mantiene al cambiar el filtro. */
  const [selected, setSelected] = useState<Set<number> | null>(null);
  const [pricing, setPricing] = useState(false);
  const [lot, setLot] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, []),
  );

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
      const [data, reserved] = await Promise.all([fetchCollection(), fetchReservations()]);
      setReservations(reserved);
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
      headerLeft: () => (
        <Pressable onPress={back} hitSlop={8} style={styles.back}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
      ),
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: 16, marginRight: 12 }}>
          <Pressable onPress={() => setLot(true)} disabled={!rows.length}>
            <Text style={styles.link}>Lote</Text>
          </Pressable>
          <Pressable onPress={share} disabled={!rows.length}>
            <Text style={styles.link}>Compartir</Text>
          </Pressable>
        </View>
      ),
    });
  }, [navigation, share, rows.length]);

  const visible = useMemo(() => {
    const q = normalize(filter);
    const filtered = rows.filter(
      (r) =>
        (!q || normalize(`${r.printing.name} ${r.printing.editionTitle} ${printingSagas(r.printing).join(' ')}`).includes(q)) &&
        (only !== 'unpriced' || r.price == null),
    );
    if (sort === 'name') return filtered;
    const sign = sort === 'priceDesc' ? -1 : 1;
    // Las cartas sin precio van al final; `rows` ya viene por nombre y el sort es estable.
    return [...filtered].sort((a, b) =>
      a.price == null || b.price == null ? (a.price == null ? 1 : 0) - (b.price == null ? 1 : 0) : sign * (a.price - b.price),
    );
  }, [rows, filter, sort, only]);

  const totals = useMemo(
    () => ({
      cards: rows.reduce((n, r) => n + r.quantity, 0),
      unique: rows.length,
      reserved: rows.reduce((n, r) => n + reservedOf(r), 0),
    }),
    [rows],
  );

  const unoffered = useMemo(() => visible.filter((r) => r.for_trade < r.quantity), [visible]);
  // Mismo criterio que `visible`: una búsqueda que normaliza a vacío no filtra.
  const filtered = Boolean(normalize(filter) || only);

  function offerVisible() {
    const n = unoffered.length;
    Alert.alert(
      filtered ? 'Ofrecer las filtradas' : 'Ofrecer toda la colección',
      `Se ofrecen todas las copias de ${n} ${n === 1 ? 'carta' : 'cartas'}${filtered ? ' de la lista filtrada' : ''}.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Ofrecer',
          onPress: async () => {
            try {
              await offerAll(unoffered);
            } catch (e) {
              Alert.alert('No se pudo actualizar', (e as Error).message);
            }
            load();
          },
        },
      ],
    );
  }

  async function changeQty(entry: Entry, quantity: number) {
    const reserved = reservedOf(entry);
    if (quantity < reserved) {
      return Alert.alert(
        `${reserved} ${reserved === 1 ? 'copia reservada' : 'copias reservadas'}`,
        'Para bajar la cantidad, liberá la reserva o marcala como entregada en Tratos.',
      );
    }
    const previous = rows;
    setRows((rs) =>
      quantity <= 0 ? rs.filter((r) => r !== entry) : rs.map((r) => (r === entry ? { ...r, quantity } : r)),
    );
    try {
      if (quantity <= 0) await deleteRow(entry.printing_id);
      else await updateRow(entry.printing_id, { quantity });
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

  function toggle(id: number) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function savePrices(price: number | null) {
    const ids = selected ?? new Set<number>();
    setPricing(false);
    setSelected(null);
    setRows((rs) => rs.map((r) => (ids.has(r.printing_id) ? { ...r, price } : r)));
    try {
      await setPrices([...ids], price);
    } catch (e) {
      Alert.alert('No se pudo actualizar', (e as Error).message);
      // Las tandas anteriores pueden haberse guardado: mostrar lo que quedó en Supabase.
      load();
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
        {unoffered.length ? (
          <Pressable onPress={offerVisible} hitSlop={8} style={styles.offerAll}>
            <Text style={styles.link}>{filtered ? 'Ofrecer filtradas' : 'Ofrecer todas'}</Text>
          </Pressable>
        ) : null}
      </View>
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
            onPress={() => (selected ? toggle(item.printing_id) : setEditing(item))}
            onLongPress={() => (selected ? toggle(item.printing_id) : setSelected(new Set([item.printing_id])))}
            selected={selected?.has(item.printing_id)}
            subtitle={
              [
                item.for_trade ? `Ofrecida: ${item.for_trade}` : '',
                reservedOf(item) ? `Reservada: ${reservedOf(item)}` : '',
                item.price != null ? formatPrice(item.price) : '',
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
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
            {selected.size} {selected.size === 1 ? 'seleccionada' : 'seleccionadas'}
          </Text>
          <Pressable
            onPress={() => setSelected((s) => new Set([...(s ?? []), ...visible.map((r) => r.printing_id)]))}
            hitSlop={8}>
            <Text style={styles.link}>{filtered ? 'Filtradas' : 'Todas'}</Text>
          </Pressable>
          <Pressable onPress={() => setPricing(true)} disabled={!selected.size} hitSlop={8}>
            <Text style={[styles.link, !selected.size && { opacity: 0.4 }]}>Precio</Text>
          </Pressable>
          <Pressable onPress={() => setSelected(null)} hitSlop={8}>
            <Text style={styles.link}>Listo</Text>
          </Pressable>
        </View>
      ) : null}
      {lot ? (
        <LotBuilder
          rows={rows.map((r) => ({ printing: r.printing, price: r.price, available: availableOf(r) }))}
          onClose={() => setLot(false)}
        />
      ) : null}
      {pricing && selected ? (
        <PriceDialog
          title={`Precio de ${selected.size} ${selected.size === 1 ? 'carta' : 'cartas'}`}
          suggestedPrices={topPrices}
          onClose={() => setPricing(false)}
          onSave={savePrices}
        />
      ) : null}
      {editing ? (
        <CardDetail
          key={editing.printing_id}
          printing={editing.printing}
          quantity={editing.quantity}
          price={editing.price}
          forTrade={editing.for_trade}
          reservations={reservations.filter((r) => r.printing_id === editing.printing_id)}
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
  sorts: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  offerAll: { marginLeft: 'auto', paddingHorizontal: 4 },
  sort: { borderRadius: 16, borderWidth: 1, borderColor: colors.accent, paddingVertical: 6, paddingHorizontal: 12 },
  sortActive: { backgroundColor: colors.accent },
  sortText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  sortTextActive: { color: colors.bg },
  link: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  back: { paddingHorizontal: 16 },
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
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
