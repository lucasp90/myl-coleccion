import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, SectionList, Share, StyleSheet, Text, View } from 'react-native';

import { getPrinting } from '../lib/catalog';
import type { Printing } from '../lib/matcher';
import {
  deliverReservation,
  fetchCollection,
  fetchReservations,
  releaseReservation,
  type CollectionRow,
  type Reservation,
} from '../lib/supabase';
import { colors } from '../lib/theme';
import { formatPrice } from './CardDetail';
import { CardRow } from './CardRow';
import { NewReservation, personKey } from './NewReservation';

type Entry = CollectionRow & { printing: Printing };
type Item = Reservation & { printing: Printing; price: number | null };
type Group = { key: string; title: string; copies: number; total: number; unpriced: number; data: Item[] };

/** Reservas sueltas (las de un cambio pendiente se ven en Cambios), agrupadas por persona. */
export function ReservationsView() {
  const [items, setItems] = useState<Item[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<{ person: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rows, reservations] = await Promise.all([fetchCollection(), fetchReservations()]);
      const collection = rows
        .map((r) => ({ ...r, printing: getPrinting(r.printing_id) }))
        .filter((r): r is Entry => Boolean(r.printing))
        .sort((a, b) => a.printing.name.localeCompare(b.printing.name, 'es'));
      const byId = new Map(collection.map((r) => [r.printing_id, r]));
      setEntries(collection);
      setItems(
        reservations
          .filter((r) => r.trade_id == null)
          .map((r) => ({ ...r, printing: byId.get(r.printing_id)?.printing, price: byId.get(r.printing_id)?.price ?? null }))
          .filter((r): r is Item => Boolean(r.printing)),
      );
    } catch (e) {
      Alert.alert('No se pudieron cargar las reservas', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Se agrupa por nombre sin mayúsculas ni acentos: "José" y "jose" son la misma persona.
  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    for (const r of items) {
      const key = personKey(r.person);
      const g = map.get(key) ?? { key, title: r.person, copies: 0, total: 0, unpriced: 0, data: [] };
      g.copies += r.quantity;
      if (r.price != null) g.total += r.quantity * r.price;
      else g.unpriced += r.quantity;
      g.data.push(r);
      map.set(key, g);
    }
    const list = [...map.values()].sort((a, b) => a.title.localeCompare(b.title, 'es'));
    for (const g of list) g.data.sort((a, b) => a.printing.name.localeCompare(b.printing.name, 'es'));
    return list;
  }, [items]);

  const people = useMemo(() => groups.map((g) => g.title), [groups]);

  function share(g: Group) {
    const lines = g.data.map(
      (r) =>
        `• ${r.printing.name} (${r.printing.editionTitle} #${r.printing.number}) x${r.quantity}${
          r.price != null ? ` — ${formatPrice(r.price)}${r.quantity > 1 ? ' c/u' : ''}` : ''
        }`,
    );
    const message = [
      `Cartas reservadas para ${g.title}:`,
      ...lines,
      ...(g.total ? ['', `Total: ${formatPrice(g.total)}${g.unpriced ? ` (+${g.unpriced} sin precio)` : ''}`] : []),
    ].join('\n');
    Share.share({ message });
  }

  async function run(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      Alert.alert('No se pudo actualizar', (e as Error).message);
    }
    load();
  }

  function deliverAll(g: Group) {
    Alert.alert(
      `¿Entregar todo a ${g.title}?`,
      `Se descuentan ${g.copies} ${g.copies === 1 ? 'copia' : 'copias'} de tu colección.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Entregar todo',
          onPress: () =>
            run(async () => {
              // Una por una: si alguna falla, las anteriores ya quedan entregadas.
              for (const r of g.data) await deliverReservation(r.id, r.quantity);
            }),
        },
      ],
    );
  }

  function manage(r: Item) {
    Alert.alert(r.printing.name, `${r.quantity} ${r.quantity === 1 ? 'copia reservada' : 'copias reservadas'} para ${r.person}.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Liberar', onPress: () => run(() => releaseReservation(r.id)) },
      {
        text: 'Entregada',
        onPress: () =>
          Alert.alert('¿Entregada?', `Se descuentan ${r.quantity} de tu colección.`, [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Entregada', onPress: () => run(() => deliverReservation(r.id, r.quantity)) },
          ]),
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <Pressable onPress={() => setAdding({ person: '' })} style={styles.add}>
        <Text style={styles.link}>+ Nueva reserva</Text>
      </Pressable>
      <SectionList
        sections={groups}
        keyExtractor={(r) => String(r.id)}
        contentContainerStyle={{ gap: 6, paddingBottom: 24 }}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}
        ListEmptyComponent={
          loading ? undefined : <Text style={styles.empty}>No tenés reservas. Tocá «Nueva reserva» para apartar cartas.</Text>
        }
        renderSectionHeader={({ section: g }) => (
          <View style={styles.header}>
            <Text style={styles.person}>{g.title}</Text>
            <Text style={styles.meta}>
              {g.copies} {g.copies === 1 ? 'copia' : 'copias'}
              {g.total ? ` · ${formatPrice(g.total)}` : ''}
              {g.unpriced ? ` · ${g.unpriced} sin precio` : ''}
            </Text>
            <View style={styles.actions}>
              <Pressable onPress={() => setAdding({ person: g.title })} hitSlop={8}>
                <Text style={styles.link}>Agregar</Text>
              </Pressable>
              <Pressable onPress={() => share(g)} hitSlop={8}>
                <Text style={styles.link}>Enviar lista</Text>
              </Pressable>
              <Pressable onPress={() => deliverAll(g)} hitSlop={8}>
                <Text style={styles.link}>Entregar todo</Text>
              </Pressable>
            </View>
          </View>
        )}
        renderItem={({ item }) => (
          <CardRow
            printing={item.printing}
            onPress={() => manage(item)}
            subtitle={`x${item.quantity}${item.price != null ? ` · ${formatPrice(item.price)}${item.quantity > 1 ? ' c/u' : ''}` : ''}`}
          />
        )}
      />
      {adding ? (
        <NewReservation
          people={people}
          entries={entries}
          initialPerson={adding.person}
          onClose={() => {
            setAdding(null);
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
  header: { gap: 2, paddingTop: 12, paddingBottom: 2, paddingHorizontal: 4 },
  actions: { flexDirection: 'row', gap: 20, marginTop: 4 },
  person: { color: colors.text, fontSize: 17, fontWeight: '700' },
  meta: { color: colors.muted },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 24 },
});
