import { StyleSheet, Text, View } from 'react-native';

import { costCurve, typeCounts, type DeckItem } from '../lib/deck';
import { colors } from '../lib/theme';

const BAR_HEIGHT = 56;

/** Curva de coste (sin el Oro) y copias por tipo. */
export function DeckStats({ items }: { items: DeckItem[] }) {
  const { buckets, noCost } = costCurve(items);
  const types = typeCounts(items);
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Curva de coste</Text>
      <View style={styles.curve}>
        {buckets.map((b) => (
          <View key={b.label} style={styles.column}>
            <Text style={styles.value}>{b.count || ''}</Text>
            <View style={[styles.bar, { height: Math.max(2, (b.count / max) * BAR_HEIGHT) }, !b.count && styles.empty]} />
            <Text style={styles.label}>{b.label}</Text>
          </View>
        ))}
      </View>
      {noCost ? <Text style={styles.note}>{noCost} sin coste cargado</Text> : null}
      <Text style={styles.title}>Por tipo</Text>
      <View style={styles.types}>
        {types.length ? (
          types.map((t) => (
            <Text key={t.type} style={styles.type}>
              {t.type} <Text style={styles.typeCount}>{t.count}</Text>
            </Text>
          ))
        ) : (
          <Text style={styles.note}>Sin cartas</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, gap: 4 },
  title: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  curve: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: BAR_HEIGHT + 34 },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  value: { color: colors.text, fontSize: 11, fontVariant: ['tabular-nums'] },
  bar: { width: '100%', borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: colors.accent },
  empty: { backgroundColor: colors.border },
  label: { color: colors.muted, fontSize: 11, marginTop: 2 },
  note: { color: colors.muted, fontSize: 11 },
  types: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 2 },
  type: { color: colors.text, fontSize: 13 },
  typeCount: { color: colors.accent, fontWeight: '700' },
});
