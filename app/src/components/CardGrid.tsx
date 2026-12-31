import { StyleSheet, Text, View } from 'react-native';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { CardImage } from './CardImage';

export type GridItem = { printing: Printing; count: number; label?: string };

/** Grilla de miniaturas para las imágenes que se comparten: cantidad arriba a la derecha y una etiqueta debajo. */
export function CardGrid({ items, onSettled }: { items: GridItem[]; onSettled: (id: number) => void }) {
  return (
    <View style={styles.grid}>
      {items.map((i) => (
        <View key={i.printing.id} style={styles.cell}>
          <CardImage printing={i.printing} style={styles.thumb} contentFit="cover" onSettled={() => onSettled(i.printing.id)} />
          {i.count > 1 ? <Text style={styles.badge}>x{i.count}</Text> : null}
          {i.label ? <Text style={styles.label}>{i.label}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  cell: { width: '23%', alignItems: 'center' },
  thumb: { width: '100%', aspectRatio: 0.7, borderRadius: 4, backgroundColor: colors.border },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: colors.accent,
    color: colors.bg,
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  label: { color: colors.text, fontSize: 11, fontWeight: '600', marginTop: 2 },
});
