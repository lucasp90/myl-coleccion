import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { CardRow, Stepper } from './CardRow';

type Added = { id: number; label: string; status: 'saving' | 'ok' | 'error' };

/** `max: 0` deja la opción grisada y sin poder elegirse (p. ej. ya está el máximo de copias en el mazo). */
export type PickerOption = { printing: Printing; subtitle?: string; max?: number };

type Props = {
  title: string;
  placeholder: string;
  /** Opciones para el texto buscado. */
  search: (query: string) => PickerOption[];
  /** Contenido opcional debajo del buscador (p. ej. filtros por tipo del formato). */
  header?: React.ReactNode;
  /** Si el teclado se abre automáticamente al abrir el picker (default true). */
  autoFocus?: boolean;
  /** Mientras se cargan las opciones (p. ej. la colección). */
  loading?: boolean;
  onPick: (printing: Printing, quantity: number) => Promise<void>;
  onClose: () => void;
};

/** Buscar una carta y agregar N copias; se pueden agregar varias antes de cerrar. */
export function CardPicker({ title, placeholder, search, header, autoFocus = true, loading, onPick, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState<Added[]>([]);
  const results = useMemo(() => search(query), [search, query]);
  // De a una por vez, para que cada carta se guarde sobre lo que guardó la anterior.
  const queue = useRef(Promise.resolve());
  const nextId = useRef(0);
  const pending = added.filter((a) => a.status === 'saving').length;

  function pick(o: PickerOption) {
    const n = Math.min(quantity, o.max ?? quantity);
    const id = nextId.current++;
    const set = (status: Added['status']) => setAdded((list) => list.map((a) => (a.id === id ? { ...a, status } : a)));
    setAdded((list) => [...list, { id, label: `${o.printing.name} x${n}`, status: 'saving' }]);
    queue.current = queue.current.then(async () => {
      try {
        await onPick(o.printing, n);
        set('ok');
      } catch (e) {
        set('error');
        Alert.alert('No se pudo agregar', `${o.printing.name}: ${(e as Error).message}`);
      }
    });
  }

  return (
    <Modal
      visible
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (pending === 0) onClose();
      }}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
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
            autoFocus={autoFocus}
          />
          {header}
          {added.length ? (
            <View style={styles.added}>
              {pending ? <ActivityIndicator size="small" color={colors.accent} /> : null}
              <Text style={styles.addedText}>
                {added.map((a, i) => (
                  <Text key={a.id} style={styles[a.status]}>
                    {i ? ' · ' : ''}
                    {a.status === 'ok' ? '✓ ' : a.status === 'error' ? '✗ ' : ''}
                    {a.label}
                    {a.status === 'saving' ? '…' : ''}
                  </Text>
                ))}
              </Text>
            </View>
          ) : null}
          <FlatList
            data={results}
            keyExtractor={(o) => String(o.printing.id)}
            contentContainerStyle={{ gap: 6 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              loading ? (
                <ActivityIndicator style={styles.empty} color={colors.accent} />
              ) : (
                <Text style={styles.empty}>Sin resultados.</Text>
              )
            }
            renderItem={({ item }) =>
              item.max === 0 ? (
                <View style={styles.maxed}>
                  <CardRow printing={item.printing} subtitle={item.subtitle} />
                </View>
              ) : (
                <CardRow printing={item.printing} onPress={() => pick(item)} subtitle={item.subtitle} />
              )
            }
          />
          <Pressable style={styles.close} onPress={onClose} disabled={pending > 0}>
            <Text style={[styles.closeTxt, pending > 0 && { color: colors.muted }]}>
              {pending ? `Guardando ${pending}…` : 'Listo'}
            </Text>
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
  added: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  addedText: { flex: 1 },
  saving: { color: colors.muted },
  ok: { color: colors.ok },
  error: { color: colors.danger },
  maxed: { opacity: 0.4 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 16 },
  close: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 24 },
  closeTxt: { color: colors.accent, fontSize: 16, fontWeight: '700' },
});
