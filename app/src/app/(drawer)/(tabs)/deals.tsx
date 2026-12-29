import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ReservationsView } from '../../../components/ReservationsView';
import { TradesView } from '../../../components/TradesView';
import { colors } from '../../../lib/theme';

const TABS = [
  { value: 'reservations', label: 'Reservas' },
  { value: 'trades', label: 'Cambios' },
] as const;

export default function DealsScreen() {
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('reservations');
  return (
    <View style={styles.container}>
      <View style={styles.segment}>
        {TABS.map((t) => (
          <Pressable key={t.value} onPress={() => setTab(t.value)} style={[styles.option, tab === t.value && styles.active]}>
            <Text style={[styles.text, tab === t.value && styles.activeText]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      {tab === 'reservations' ? <ReservationsView /> : <TradesView />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 8, backgroundColor: colors.bg },
  segment: { flexDirection: 'row', borderRadius: 10, borderWidth: 1, borderColor: colors.accent, overflow: 'hidden' },
  option: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  active: { backgroundColor: colors.accent },
  text: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  activeText: { color: colors.bg },
});
