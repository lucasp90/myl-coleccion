import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors } from '../lib/theme';
import { formatPrice, parsePrice, priceText } from './CardDetail';

type Props = {
  title: string;
  suggestedPrices: number[];
  onClose: () => void;
  /** `null` quita el precio. */
  onSave: (price: number | null) => void;
};

/** Precio para varias cartas a la vez. */
export function PriceDialog({ title, suggestedPrices, onClose, onSave }: Props) {
  const [price, setPrice] = useState('');

  function save() {
    const parsed = parsePrice(price);
    if (parsed === null) return Alert.alert('Precio inválido', 'Usá un formato como 2.000 o 2.000,50.');
    onSave(parsed);
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            placeholder="Precio (ARS)"
            placeholderTextColor={colors.muted}
            value={price}
            onChangeText={setPrice}
            onSubmitEditing={save}
            autoFocus
          />
          {suggestedPrices.length ? (
            <View style={styles.chips}>
              {suggestedPrices.map((p) => (
                <Pressable key={p} onPress={() => setPrice(priceText(p))} style={styles.chip}>
                  <Text style={styles.chipText}>{formatPrice(p)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.actions}>
            <Pressable onPress={() => onSave(null)} style={[styles.button, styles.left]}>
              <Text style={styles.remove}>Quitar precio</Text>
            </Pressable>
            <Pressable onPress={onClose} style={styles.button}>
              <Text style={styles.cancel}>Cancelar</Text>
            </Pressable>
            <Pressable onPress={save} style={[styles.button, styles.primary]}>
              <Text style={styles.save}>Guardar</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: colors.card, borderRadius: 14, padding: 18, gap: 10, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  input: {
    backgroundColor: colors.bg,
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  button: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10 },
  left: { marginRight: 'auto', paddingHorizontal: 0 },
  primary: { backgroundColor: colors.accent },
  remove: { color: colors.danger, fontSize: 15 },
  cancel: { color: colors.muted, fontSize: 16 },
  save: { color: colors.bg, fontSize: 16, fontWeight: '700' },
});
