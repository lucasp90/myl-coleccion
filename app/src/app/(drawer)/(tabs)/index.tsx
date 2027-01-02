import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ActionButton, dashboardStyles, Muted, Section, type Icon } from '../../../components/Dashboard';
import { personKey } from '../../../components/NewReservation';
import { appVersion, releases, WhatsNew } from '../../../components/WhatsNew';
import { getPrinting, useCatalogVersion } from '../../../lib/catalog';
import { DECK_SIZE, deckCount } from '../../../lib/deck';
import { fetchCollection, fetchDecks, fetchReservations, fetchTrades, fetchWishlist } from '../../../lib/data';
import { usePending } from '../../../lib/pending';
import { colors } from '../../../lib/theme';

type Summary = {
  collection: { cards: number; unique: number; offered: number };
  decks: { count: number; complete: number };
  wanted: number;
  deals: { reserved: number; people: number; trades: number };
};

export default function HomeScreen() {
  const { items, setMode } = usePending();
  const pending = items.reduce((n, i) => n + i.quantity, 0);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);

  const catalogVersion = useCatalogVersion();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [collection, decks, wishlist, reservations, trades] = await Promise.all([
        fetchCollection(),
        fetchDecks(),
        fetchWishlist(),
        fetchReservations(),
        fetchTrades(),
      ]);
      const rows = collection.filter((r) => getPrinting(r.printing_id));
      const own = reservations.filter((r) => r.trade_id == null);
      setSummary({
        collection: {
          cards: rows.reduce((n, r) => n + r.quantity, 0),
          unique: rows.length,
          offered: rows.reduce((n, r) => n + Math.min(r.for_trade, r.quantity), 0),
        },
        decks: {
          count: decks.length,
          complete: decks.filter((d) => deckCount(d.deck_cards.filter((c) => getPrinting(c.printing_id))) === DECK_SIZE)
            .length,
        },
        wanted: wishlist.filter((r) => getPrinting(r.printing_id)).reduce((n, r) => n + r.quantity, 0),
        deals: {
          reserved: own.reduce((n, r) => n + r.quantity, 0),
          people: new Set(own.map((r) => personKey(r.person))).size,
          trades: trades.filter((t) => !t.done_at || (t.money !== 0 && !t.paid)).length,
        },
      });
    } catch (e) {
      Alert.alert('No se pudo cargar el inicio', (e as Error).message);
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

  const addTo = (href: Href) => {
    setMode('add');
    router.navigate(href);
  };

  const c = summary?.collection;
  const d = summary?.decks;
  const deals = summary?.deals;

  return (
    <ScrollView
      style={dashboardStyles.container}
      contentContainerStyle={dashboardStyles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}>
      <View style={styles.tiles}>
        <Tile
          icon="albums"
          title="Mi colección"
          lines={c ? [`${c.cards} cartas · ${c.unique} distintas`, `${c.offered} ofrecidas`] : ['Cargando…']}
          onPress={() => router.navigate('/collection')}
        />
        <Tile
          icon="layers"
          title="Mazos"
          lines={
            d
              ? d.count
                ? [`${d.count} ${d.count === 1 ? 'mazo' : 'mazos'}`, `${d.complete} ${d.complete === 1 ? 'completo' : 'completos'}`]
                : ['Todavía no armaste ninguno']
              : ['Cargando…']
          }
          onPress={() => router.navigate('/decks')}
        />
      </View>

      <View style={dashboardStyles.actions}>
        <ActionButton icon="scan" label="Escanear cartas" onPress={() => addTo('/scan')} primary />
        <ActionButton icon="search" label="Buscar y agregar" onPress={() => addTo('/search')} />
      </View>
      {pending ? (
        <Pressable style={styles.pending} onPress={() => router.navigate('/scan')}>
          <Ionicons name="time" size={18} color={colors.bg} />
          <Text style={styles.pendingTxt}>
            {pending} {pending === 1 ? 'carta pendiente' : 'cartas pendientes'} de guardar
          </Text>
        </Pressable>
      ) : null}

      <Section title="Deseados" onPress={() => router.navigate('/wishlist')}>
        <Muted>{summary?.wanted ? `${summary.wanted} cartas buscadas` : 'Todavía no buscás ninguna carta.'}</Muted>
      </Section>

      <Section title="Tratos" onPress={() => router.navigate('/deals')}>
        {deals && (deals.reserved || deals.trades) ? (
          <>
            {deals.reserved ? (
              <Muted>
                {deals.reserved} {deals.reserved === 1 ? 'carta reservada' : 'cartas reservadas'} para {deals.people}{' '}
                {deals.people === 1 ? 'persona' : 'personas'}
              </Muted>
            ) : null}
            {deals.trades ? (
              <Muted>
                {deals.trades} {deals.trades === 1 ? 'cambio pendiente' : 'cambios pendientes'}
              </Muted>
            ) : null}
          </>
        ) : (
          <Muted>No hay reservas ni cambios pendientes.</Muted>
        )}
      </Section>

      <Pressable onPress={() => setShowChangelog(true)}>
        <Text style={styles.version}>{appVersion ? `v${appVersion} · ` : ''}Novedades</Text>
      </Pressable>
      {showChangelog ? <WhatsNew releases={releases} title="Novedades" onClose={() => setShowChangelog(false)} /> : null}
    </ScrollView>
  );
}

function Tile({ icon, title, lines, onPress }: { icon: Icon; title: string; lines: string[]; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.tile, pressed && { opacity: 0.75 }]} onPress={onPress}>
      <Ionicons name={icon} size={34} color={colors.accent} />
      <Text style={styles.tileTitle}>{title}</Text>
      {lines.map((l) => (
        <Text key={l} style={styles.tileLine}>
          {l}
        </Text>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    gap: 4,
    padding: 16,
    minHeight: 150,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  tileTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 6 },
  tileLine: { color: colors.muted },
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
  version: { color: colors.muted, textAlign: 'center', textDecorationLine: 'underline', padding: 8 },
});
