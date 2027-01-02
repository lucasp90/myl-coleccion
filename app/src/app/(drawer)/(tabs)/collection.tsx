import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatPrice } from '../../../components/CardDetail';
import { ActionButton, Bars, dashboardStyles, ListRows, Muted, Section, Stat, StatRow } from '../../../components/Dashboard';
import { getPrinting, useCatalogVersion } from '../../../lib/catalog';
import { fetchCollection, type CollectionRow } from '../../../lib/data';
import type { Printing } from '../../../lib/matcher';
import { collectionStats, type CollectionEntry } from '../../../lib/stats';
import { colors } from '../../../lib/theme';

export default function CollectionDashboard() {
  const [rows, setRows] = useState<CollectionEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const catalogVersion = useCatalogVersion();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const collection = await fetchCollection();
      setRows(
        collection
          .map((r) => ({ ...r, printing: getPrinting(r.printing_id) }))
          .filter((r): r is CollectionRow & { printing: Printing } => Boolean(r.printing)),
      );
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

  const stats = useMemo(() => collectionStats(rows), [rows]);
  const cards = () => router.navigate('/cards');

  return (
    <ScrollView
      style={dashboardStyles.container}
      contentContainerStyle={dashboardStyles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.accent} />}>
      <StatRow>
        <Stat value={stats.cards} label="cartas" />
        <Stat value={stats.unique} label="distintas" />
        <Stat value={stats.offered} label="ofrecidas" />
        {stats.reserved ? <Stat value={stats.reserved} label="reservadas" /> : null}
      </StatRow>
      {stats.value > 0 ? <Text style={styles.value}>Valor cargado: {formatPrice(stats.value)}</Text> : null}

      <View style={dashboardStyles.actions}>
        <ActionButton icon="albums" label="Ver cartas" onPress={cards} primary />
      </View>

      <Section title="Por edición" onPress={cards}>
        {stats.sagas.length ? (
          <Bars rows={stats.sagas} />
        ) : (
          <Muted>{loading ? 'Cargando…' : 'Todavía no hay cartas. ¡Escaneá algunas!'}</Muted>
        )}
      </Section>

      {stats.products.length ? (
        <Section title="Productos con más cartas" onPress={cards}>
          <ListRows rows={stats.products} />
        </Section>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  value: { color: colors.muted, textAlign: 'center' },
});
