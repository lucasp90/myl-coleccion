import { useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { CardRow, Stepper } from './CardRow';

export type PickerOption = { printing: Printing; subtitle?: string; max?: number };

type Props = {
  title: string;
  placeholder: string;
  /** Opciones para el texto buscado. */
  search: (query: string) => PickerOption[];
  onPick: (printing: Printing, quantity: number) => Promise<void>;
  onClose: () => void;
};

/** Buscar una carta y agregar N copias; se pueden agregar varias antes de cerrar. */
export function CardPicker({ title, placeholder, search, onPick, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [done, setDone] = useState<string[]>([]);
  const results = useMemo(() => search(query), [search, query]);

  async function pick(o: PickerOption) {
    const n = Math.min(quantity, o.max ?? quantity);
    try {
      await onPick(o.printing, n);
      setDone((d) => [...d, `${o.printing.name} x${n}`]);
    } catch (e) {
      Alert.alert('No se pudo agregar', (e as Error).message);
    }
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.row}>
            <Text style={styles.label}>Copias por carta</Text>
            <Stepper value={quantity} onChange={(q) => setQuantity(Math.max(1, q))} />
          </View>
          <TextInput
            style={styles.input}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            autoFocus
          />
          {done.length ? <Text style={styles.done}>Agregadas: {done.join(' · ')}</Text> : null}
          <FlatList
            data={results}
            keyExtractor={(o) => String(o.printing.id)}
            contentContainerStyle={{ gap: 6 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.empty}>Sin resultados.</Text>}
            renderItem={({ item }) => <CardRow printing={item.printing} onPress={() => pick(item)} subtitle={item.subtitle} />}
          />
          <Pressable style={styles.close} onPress={onClose}>
            <Text style={styles.closeTxt}>Listo</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { height: '90%', backgroundColor: colors.bg, padding: 12, gap: 8, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: colors.text, fontSize: 15 },
  done: { color: colors.ok },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 16 },
  close: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 24 },
  closeTxt: { color: colors.accent, fontSize: 16, fontWeight: '700' },
});
