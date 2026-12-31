import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getMatcher } from '../lib/catalog';
import { DECK_SIZE, deckCount, parseDeckList, type DeckItem } from '../lib/deck';
import { colors } from '../lib/theme';

type Props = { current: number; onAdd: (items: DeckItem[]) => Promise<void>; onClose: () => void };

/** Pegar una lista de cartas ("3 Anubis", una por línea) para sumarlas al mazo. */
export function DeckPaste({ current, onAdd, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const parsed = useMemo(() => {
    const matcher = getMatcher();
    return parseDeckList(text, matcher.printings, (q) => matcher.search(q, 100));
  }, [text]);
  const count = deckCount(parsed.items);
  const over = current + count > DECK_SIZE;

  async function add() {
    setSaving(true);
    try {
      await onAdd(parsed.items);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { marginTop: insets.top + 24, paddingBottom: insets.bottom + 12 }]}>
          <Text style={styles.title}>Pegar lista</Text>
          <Text style={styles.muted}>{'Una carta por línea: "3 Anubis", "Anubis x3" o la lista que comparte la app.'}</Text>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={'3 Anubis\n2 Cetro de Ra'}
            placeholderTextColor={colors.muted}
            multiline
            autoFocus
            textAlignVertical="top"
          />
          <ScrollView style={styles.report}>
            {text.trim() ? (
              <Text style={styles.text}>
                {count} {count === 1 ? 'carta reconocida' : 'cartas reconocidas'}
                {over ? ` · el mazo quedaría con ${current + count}/${DECK_SIZE}` : ''}
              </Text>
            ) : null}
            {parsed.unknown.length ? (
              <Text style={styles.danger}>No reconocí: {parsed.unknown.join(' · ')}</Text>
            ) : null}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable onPress={onClose} style={[styles.button, styles.secondary]}>
              <Text style={styles.secondaryTxt}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={add}
              disabled={!count || over || saving}
              style={[styles.button, styles.primary, (!count || over || saving) && { opacity: 0.5 }]}>
              <Text style={styles.primaryTxt}>{saving ? 'Agregando…' : `Agregar ${count}`}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { flex: 1, backgroundColor: colors.bg, padding: 12, gap: 10, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  muted: { color: colors.muted },
  text: { color: colors.text },
  danger: { color: colors.danger, marginTop: 4 },
  input: {
    flex: 1,
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 15,
  },
  report: { maxHeight: 90, flexGrow: 0 },
  actions: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
  primary: { backgroundColor: colors.accent },
  primaryTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  secondary: { borderWidth: 1, borderColor: colors.accent },
  secondaryTxt: { color: colors.accent, fontSize: 16, fontWeight: '700' },
});
