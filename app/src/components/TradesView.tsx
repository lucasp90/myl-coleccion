import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';

import { fetchEntries, type Entry } from '../lib/catalog';
import { fetchReservations, fetchTrades, type Reservation, type Trade } from '../lib/supabase';
import { colors } from '../lib/theme';
import { formatPrice } from './CardDetail';
import { personKey } from './NewReservation';
import { TradeEditor } from './TradeEditor';

/** Pendiente: falta concretarlo o falta el pago. */
const isOpen = (t: Trade) => !t.done_at || (t.money !== 0 && !t.paid);

export function TradesView() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  /** La colección solo hace falta para elegir qué doy: se pide al abrir ese buscador. */
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const entriesRequest = useRef<Promise<void> | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<{ id: number | null } | null>(null);

  /** Solo reservas y cambios: lo que cambia mientras se edita un cambio. */
  const loadDeals = useCallback(async () => {
    const [res, ts] = await Promise.all([fetchReservations(), fetchTrades()]);
    setReservations(res);
    setTrades(ts);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, ts] = await Promise.all([fetchReservations(), fetchTrades()]);
      // La colección pudo cambiar en otra pantalla: se vuelve a pedir la próxima vez que haga falta.
      entriesRequest.current = null;
      setEntries(null);
      setReservations(res);
      setTrades(ts);
    } catch (e) {
      Alert.alert('No se pudieron cargar los cambios', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const loadEntries = useCallback(() => {
    // Las reservas se piden de nuevo junto con la colección para que las dos estén al mismo momento.
    entriesRequest.current ??= Promise.all([fetchEntries(), fetchReservations()])
      .then(([rows, res]) => {
        setEntries(rows);
        setReservations(res);
      })
      .catch((e) => {
        entriesRequest.current = null;
        Alert.alert('No se pudo cargar tu colección', (e as Error).message);
      });
    return entriesRequest.current;
  }, []);

  // collection.reserved es la suma de las reservas: se recalcula acá para no recargar la colección.
  const available = useMemo(() => {
    const reserved = new Map<number, number>();
    for (const r of reservations) reserved.set(r.printing_id, (reserved.get(r.printing_id) ?? 0) + r.quantity);
    return entries?.map((e) => ({ ...e, reserved: reserved.get(e.printing_id) ?? 0 })) ?? null;
  }, [entries, reservations]);

  const sections = useMemo(
    () =>
      [
        { title: 'Pendientes', data: trades.filter(isOpen) },
        { title: 'Historial', data: trades.filter((t) => !isOpen(t)) },
      ].filter((s) => s.data.length),
    [trades],
  );

  const people = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const name of [...reservations.map((r) => r.person), ...trades.map((t) => t.person)])
      if (!byKey.has(personKey(name))) byKey.set(personKey(name), name);
    return [...byKey.values()].sort((a, b) => a.localeCompare(b, 'es'));
  }, [reservations, trades]);

  function summary(t: Trade) {
    const give = t.done_at
      ? t.trade_items.filter((i) => i.direction === 'give').reduce((n, i) => n + i.quantity, 0)
      : reservations.filter((r) => r.trade_id === t.id).reduce((n, r) => n + r.quantity, 0);
    const get = t.trade_items.filter((i) => i.direction === 'get').reduce((n, i) => n + i.quantity, 0);
    return [
      give ? `Doy ${give}` : '',
      get ? `Recibo ${get}` : '',
      t.money > 0 ? `Me pagan ${formatPrice(t.money)}` : t.money < 0 ? `Pago ${formatPrice(-t.money)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const editingTrade = editing?.id != null ? (trades.find((t) => t.id === editing.id) ?? null) : null;

  return (
    <View style={styles.container}>
      <Pressable onPress={() => setEditing({ id: null })} style={styles.add}>
        <Text style={styles.link}>+ Nuevo cambio</Text>
      </Pressable>
      <SectionList
        sections={sections}
        keyExtractor={(t) => String(t.id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : (
            <Text style={styles.empty}>No tenés cambios. Tocá «Nuevo cambio» para cargar uno.</Text>
          )
        }
        renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
        renderItem={({ item: t }) => (
          <Pressable onPress={() => setEditing({ id: t.id })} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.person}>{t.person}</Text>
              <Text style={styles.meta}>
                {new Date(t.done_at ?? t.created_at).toLocaleDateString('es-AR')}
                {summary(t) ? ` · ${summary(t)}` : ''}
              </Text>
            </View>
            {!t.done_at ? (
              <Text style={styles.badge}>Pendiente</Text>
            ) : isOpen(t) ? (
              <Text style={[styles.badge, styles.unpaid]}>Falta pagar</Text>
            ) : null}
          </Pressable>
        )}
      />
      {editing ? (
        <TradeEditor
          key={editingTrade?.id ?? 'new'}
          trade={editingTrade}
          gives={editingTrade ? reservations.filter((r) => r.trade_id === editingTrade.id) : []}
          entries={available}
          loadEntries={loadEntries}
          people={people}
          reload={async (id) => {
            try {
              await loadDeals();
            } catch (e) {
              Alert.alert('No se pudieron cargar los cambios', (e as Error).message);
            }
            setEditing({ id });
          }}
          onClose={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  add: { alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 4 },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', marginTop: 8, marginLeft: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  person: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted },
  badge: {
    color: colors.accent,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    fontWeight: '700',
  },
  unpaid: { color: colors.danger, borderColor: colors.danger },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
