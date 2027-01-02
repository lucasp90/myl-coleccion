import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { CardImage } from './CardImage';

type Props = {
  printing: Printing;
  right?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  subtitle?: string;
  danger?: boolean;
  selected?: boolean;
};

export function CardRow({ printing, right, onPress, onLongPress, subtitle, danger, selected }: Props) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        danger && { borderColor: colors.danger },
        selected && styles.selected,
        pressed && onPress && { opacity: 0.7 },
      ]}>
      <CardImage key={printing.id} printing={printing} style={styles.thumb} contentFit="cover" />
      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {printing.name}
        </Text>
        <Text style={styles.meta} numberOfLines={2}>
          {[printing.editionTitle, `#${printing.number}`, printing.saga].filter(Boolean).join(' · ')}
        </Text>
        <Text style={[styles.meta, danger && { color: colors.danger }]} numberOfLines={1}>
          {subtitle ?? [printing.type, printing.race, printing.rarity].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

export function Stepper({
  value,
  onChange,
  canIncrease = true,
}: {
  value: number;
  onChange: (v: number) => void;
  /** `false` deja el + apagado (p. ej. ya está el máximo de copias). */
  canIncrease?: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => onChange(value - 1)} hitSlop={8} style={styles.stepBtn}>
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={styles.qty}>{value}</Text>
      <Pressable
        onPress={() => onChange(value + 1)}
        disabled={!canIncrease}
        hitSlop={8}
        style={[styles.stepBtn, !canIncrease && { opacity: 0.35 }]}>
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selected: { borderColor: colors.accent, backgroundColor: '#3a2a16' },
  thumb: { width: 48, height: 69, borderRadius: 4, backgroundColor: colors.border },
  info: { flex: 1 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTxt: { color: colors.text, fontSize: 20, lineHeight: 22 },
  qty: { color: colors.text, fontSize: 16, minWidth: 24, textAlign: 'center', fontWeight: '700' },
});
