import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatPrice } from '../../../components/CardDetail';
import { personKey } from '../../../components/NewReservation';
import { appVersion, releases, WhatsNew } from '../../../components/WhatsNew';
import { getPrinting, useCatalogVersion } from '../../../lib/catalog';
import type { Printing } from '../../../lib/matcher';
import { usePending } from '../../../lib/pending';
import { fetchCollection, fetchReservations, fetchTrades, fetchWishlist, type CollectionRow } from '../../../lib/supabase';
import { colors } from '../../../lib/theme';

type Entry = CollectionRow & { printing: Printing };

const SAGAS = [
  'Espada Sagrada', 'Helénica', 'Hijos de Daana', 'Dominios de Ra', 'Halloween',
  'El Reto', 'Mundo Gótico', 'La Ira del Nahual', 'Ragnarok', 'La Cofradía', 'Espíritu de Dragón',
];

export default function HomeScreen() {
  const { items, setMode } = usePending();
  const pending = items.reduce((n, i) => n + i.quantity, 0);
  const [rows, setRows] = useState<Entry[]>([]);
  const [wanted, setWanted] = useState(0);
  const [deals, setDeals] = useState({ reserved: 0, people: 0, trades: 0 });
  const [loading, setLoading] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);

  const catalogVersion = useCatalogVersion();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [collection, wishlist, reservations, trades] = await Promise.all([
        fetchCollection(),
        fetchWishlist(),
        fetchReservations(),
        fetchTrades(),
      ]);
      const own = reservations.filter((r) => r.trade_id == null);
      setDeals({
        reserved: own.reduce((n, r) => n + r.quantity, 0),
        people: new Set(own.map((r) => personKey(r.person))).size,
        trades: trades.filter((t) => !t.done_at || (t.money !== 0 && !t.paid)).length,
      });
      setRows(
        collection
          .map((r) => ({ ...r, printing: getPrinting(r.printing_id) }))
          .filter((r): r is Entry => Boolean(r.printing)),
      );
      setWanted(wishlist.filter((r) => getPrinting(r.printing_id)).reduce((n, r) => n + r.quantity, 0));
    } catch (e) {
      Alert.alert('No se pudo cargar la colección', (e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      // Un catálogo nuevo puede traer cartas que ya están en la colección.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, catalogVersion]),
  );

  const stats = useMemo(() => {
    const bySaga = new Map<string, number>();
    const byProduct = new Map<string, number>();
    let cards = 0;
    let offered = 0;
    let reserved = 0;
    let value = 0;
    for (const r of rows) {
      cards += r.quantity;
      offered += Math.min(r.for_trade, r.quantity);
      reserved += Math.max(0, Math.min(r.reserved, r.for_trade, r.quantity));
      if (r.price != null) value += r.price * r.quantity;
      const saga = r.printing.saga ?? 'Sin edición';
      bySaga.set(saga, (bySaga.get(saga) ?? 0) + r.quantity);
      byProduct.set(r.printing.editionTitle, (byProduct.get(r.printing.editionTitle) ?? 0) + r.quantity);
    }
    const sagas = [...SAGAS, 'Sin edición'].map((s) => [s, bySaga.get(s) ?? 0] as const).filter(([, n]) => n > 0);
    const products = [...byProduct].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return { cards, unique: rows.length, offered, reserved, value, sagas, products };
  }, [rows]);

  const addTo = (href: Href) => {
    setMode('add');
    router.navigate(href);
  };

  const maxSaga = Math.max(1, ...stats.sagas.map(([, n]) => n));

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}>
      <View style={styles.summary}>
        <Stat value={stats.cards} label="cartas" />
        <Stat value={stats.unique} label="distintas" />
        <Stat value={stats.offered} label="ofrecidas" />
        {stats.reserved ? <Stat value={stats.reserved} label="reservadas" /> : null}
      </View>
      {stats.value > 0 ? <Text style={styles.value}>Valor cargado: {formatPrice(stats.value)}</Text> : null}

      <View style={styles.actions}>
        <Action icon="scan" label="Escanear cartas" onPress={() => addTo('/scan')} primary />
        <Action icon="search" label="Buscar y agregar" onPress={() => addTo('/search')} />
      </View>
      {pending ? (
        <Pressable style={styles.pending} onPress={() => router.navigate('/scan')}>
          <Ionicons name="time" size={18} color={colors.bg} />
          <Text style={styles.pendingTxt}>
            {pending} {pending === 1 ? 'carta pendiente' : 'cartas pendientes'} de guardar
          </Text>
        </Pressable>
      ) : null}

      <Section title="Por edición" onPress={() => router.navigate('/collection')}>
        {stats.sagas.length ? (
          stats.sagas.map(([saga, n]) => (
            <View key={saga} style={styles.barRow}>
              <Text style={styles.barLabel}>{saga}</Text>
              <View style={styles.barTrack}>
                <View style={[styles.bar, { width: `${(n / maxSaga) * 100}%` }]} />
              </View>
              <Text style={styles.barValue}>{n}</Text>
            </View>
          ))
        ) : (
          <Text style={styles.muted}>{loading ? 'Cargando…' : 'Todavía no hay cartas. ¡Escaneá algunas!'}</Text>
        )}
      </Section>

      {stats.products.length ? (
        <Section title="Productos con más cartas" onPress={() => router.navigate('/collection')}>
          {stats.products.map(([product, n]) => (
            <View key={product} style={styles.listRow}>
              <Text style={styles.listLabel} numberOfLines={1}>
                {product}
              </Text>
              <Text style={styles.barValue}>{n}</Text>
            </View>
          ))}
        </Section>
      ) : null}

      <Section title="Deseados" onPress={() => router.navigate('/wishlist')}>
        <Text style={styles.muted}>{wanted ? `${wanted} cartas buscadas` : 'Todavía no buscás ninguna carta.'}</Text>
      </Section>

      <Section title="Tratos" onPress={() => router.navigate('/deals')}>
        {deals.reserved || deals.trades ? (
          <>
            {deals.reserved ? (
              <Text style={styles.muted}>
                {deals.reserved} {deals.reserved === 1 ? 'carta reservada' : 'cartas reservadas'} para {deals.people}{' '}
                {deals.people === 1 ? 'persona' : 'personas'}
              </Text>
            ) : null}
            {deals.trades ? (
              <Text style={styles.muted}>
                {deals.trades} {deals.trades === 1 ? 'cambio pendiente' : 'cambios pendientes'}
              </Text>
            ) : null}
          </>
        ) : (
          <Text style={styles.muted}>No hay reservas ni cambios pendientes.</Text>
        )}
      </Section>

      <Pressable onPress={() => setShowChangelog(true)}>
        <Text style={styles.version}>{appVersion ? `v${appVersion} · ` : ''}Novedades</Text>
      </Pressable>
      {showChangelog ? <WhatsNew releases={releases} title="Novedades" onClose={() => setShowChangelog(false)} /> : null}
    </ScrollView>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  primary,
}: {
  icon: 'scan' | 'search';
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable style={[styles.action, primary && styles.actionPrimary]} onPress={onPress}>
      <Ionicons name={icon} size={28} color={primary ? colors.bg : colors.accent} />
      <Text style={[styles.actionTxt, primary && { color: colors.bg }]}>{label}</Text>
    </Pressable>
  );
}

function Section({ title, onPress, children }: { title: string; onPress: () => void; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Pressable style={styles.sectionHeader} onPress={onPress}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.muted} />
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 12, gap: 12, paddingBottom: 32 },
  summary: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  statValue: { color: colors.accent, fontSize: 26, fontWeight: '800' },
  value: { color: colors.muted, textAlign: 'center' },
  muted: { color: colors.muted },
  actions: { flexDirection: 'row', gap: 8 },
  action: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.card,
  },
  actionPrimary: { backgroundColor: colors.accent },
  actionTxt: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  pending: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ok,
    borderRadius: 10,
    padding: 10,
  },
  pendingTxt: { color: colors.bg, fontWeight: '700' },
  section: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { color: colors.text, width: 120 },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
  barValue: { color: colors.muted, minWidth: 36, textAlign: 'right' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listLabel: { color: colors.text, flex: 1 },
  version: { color: colors.muted, textAlign: 'center', textDecorationLine: 'underline', padding: 8 },
});
