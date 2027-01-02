import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../lib/theme';

export type Icon = ComponentProps<typeof Ionicons>['name'];

export function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.statRow}>{children}</View>;
}

export function Section({ title, onPress, children }: { title: string; onPress?: () => void; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Pressable style={styles.sectionHeader} onPress={onPress} disabled={!onPress}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
      </Pressable>
      {children}
    </View>
  );
}

/** Barras horizontales: etiqueta, barra proporcional al máximo y valor. */
export function Bars({ rows }: { rows: readonly (readonly [string, number])[] }) {
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <>
      {rows.map(([label, n]) => (
        <View key={label} style={styles.barRow}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {label}
          </Text>
          <View style={styles.barTrack}>
            <View style={[styles.bar, { width: `${(n / max) * 100}%` }]} />
          </View>
          <Text style={styles.barValue}>{n}</Text>
        </View>
      ))}
    </>
  );
}

export function ListRows({ rows }: { rows: readonly (readonly [string, number])[] }) {
  return (
    <>
      {rows.map(([label, n]) => (
        <View key={label} style={styles.listRow}>
          <Text style={styles.listLabel} numberOfLines={1}>
            {label}
          </Text>
          <Text style={styles.barValue}>{n}</Text>
        </View>
      ))}
    </>
  );
}

export function ActionButton({
  icon,
  label,
  onPress,
  primary,
}: {
  icon: Icon;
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

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export const dashboardStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 12, gap: 12, paddingBottom: 32 },
  actions: { flexDirection: 'row', gap: 8 },
});

const styles = StyleSheet.create({
  muted: { color: colors.muted },
  statRow: { flexDirection: 'row', gap: 8 },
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
});
