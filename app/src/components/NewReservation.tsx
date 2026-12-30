import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { fetchEntries, type Entry } from '../lib/catalog';
import { normalize } from '../lib/matcher';
import { reserve } from '../lib/supabase';
import { colors } from '../lib/theme';
import { CardRow, Stepper } from './CardRow';

/** Clave para juntar nombres sin mayúsculas ni acentos; si no quedan letras (p. ej. "🙂"), el nombre tal cual. */
export const personKey = (name: string) => normalize(name) || name.trim();

type Props = {
  /** Nombres ya usados; si el texto coincide (sin mayúsculas ni acentos) se usa el existente. */
  people: string[];
  initialPerson?: string;
  onClose: () => void;
};

/** Aparta cartas de la colección para una persona. */
export function NewReservation({ people, initialPerson = '', onClose }: Props) {
  const [person, setPerson] = useState(initialPerson);
  /** La colección se pide al abrir: la lista de reservas no la necesita. */
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [query, setQuery] = useState('');
  const [taken, setTaken] = useState<Record<number, number>>({});
  const [done, setDone] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    fetchEntries()
      .then((rows) => live && setEntries(rows))
      .catch((e) => live && Alert.alert('No se pudo cargar tu colección', (e as Error).message));
    return () => {
      live = false;
    };
  }, []);

  const key = personKey(person);
  const label = (key && people.find((p) => personKey(p) === key)) || person.trim();
  const suggestions = people.filter((p) => personKey(p) !== key && (!key || personKey(p).includes(key))).slice(0, 8);

  const results = useMemo(() => {
    const q = normalize(query);
    return (entries ?? []).filter(
      (r) =>
        r.quantity - r.reserved - (taken[r.printing_id] ?? 0) > 0 &&
        (!q || normalize(`${r.printing.name} ${r.printing.editionTitle}`).includes(q)),
    );
  }, [entries, query, taken]);

  async function pick(r: Entry) {
    if (!label) return Alert.alert('¿Para quién?', 'Escribí el nombre antes de elegir la carta.');
    const free = r.quantity - r.reserved - (taken[r.printing_id] ?? 0);
    const n = Math.min(quantity, free);
    try {
      await reserve(r.printing_id, label, n);
      setTaken((t) => ({ ...t, [r.printing_id]: (t[r.printing_id] ?? 0) + n }));
      setDone((d) => [...d, `${r.printing.name} x${n}`]);
    } catch (e) {
      Alert.alert('No se pudo reservar', (e as Error).message);
    }
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Nueva reserva</Text>
          <TextInput
            style={styles.input}
            placeholder="Para quién"
            placeholderTextColor={colors.muted}
            value={person}
            onChangeText={setPerson}
          />
          {suggestions.length ? (
            <View style={styles.chips}>
              {suggestions.map((p) => (
                <Pressable key={p} onPress={() => setPerson(p)} style={styles.chip}>
                  <Text style={styles.chipText}>{p}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.label}>Copias por carta</Text>
            <Stepper value={quantity} onChange={(q) => setQuantity(Math.max(1, q))} />
          </View>
          <TextInput
            style={styles.input}
            placeholder="Buscar carta de tu colección…"
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
          />
          {done.length ? <Text style={styles.done}>Reservadas: {done.join(' · ')}</Text> : null}
          <FlatList
            data={results}
            keyExtractor={(r) => String(r.printing_id)}
            contentContainerStyle={{ gap: 6 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              entries ? (
                <Text style={styles.empty}>No hay cartas sin reservar que coincidan.</Text>
              ) : (
                <ActivityIndicator style={styles.empty} color={colors.accent} />
              )
            }
            renderItem={({ item }) => (
              <CardRow
                printing={item.printing}
                onPress={() => pick(item)}
                subtitle={`Sin reservar: ${item.quantity - item.reserved - (taken[item.printing_id] ?? 0)}`}
              />
            )}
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.accent, paddingVertical: 6, paddingHorizontal: 12 },
  chipText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: colors.text, fontSize: 15 },
  done: { color: colors.ok },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 16 },
  close: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 24 },
  closeTxt: { color: colors.accent, fontSize: 16, fontWeight: '700' },
});
