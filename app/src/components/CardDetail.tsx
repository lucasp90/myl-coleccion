import { useState } from 'react';
import { Alert, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { tradeckUrl } from '../lib/tradeck';
import { Stepper } from './CardRow';

export type CardDetailValue = { price: number | null; for_trade: number; reserved: number; reserved_for: string | null };

type Props = {
  printing: Printing;
  quantity: number;
  price: number | null;
  forTrade: number;
  reserved: number;
  reservedFor: string | null;
  onClose: () => void;
  onSave: (value: CardDetailValue) => void;
  /** Abre el selector para pasar la carta a otra versión. */
  onChangeVersion?: () => void;
  /** Precios para completar con un toque (los más usados en la colección). */
  suggestedPrices?: number[];
};

export const formatPrice = (price: number) => `$ ${price.toLocaleString('es-AR')}`;

/** "2.000", "2.000,50", "2000.5" → número; "" → null. El punto es de miles solo si separa grupos de 3. */
export function parsePrice(text: string): number | null {
  let s = text.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Texto del campo de precio: decimales con coma, para que `parsePrice` no lea el punto como de miles. */
const priceText = (price: number) => String(price).replace('.', ',');

/** Precio en ARS, cantidad ofrecida, reservas y referencia de Tradeck de una carta de la colección. */
export function CardDetail({
  printing,
  quantity,
  price: initialPrice,
  forTrade: initialForTrade,
  reserved: initialReserved,
  reservedFor: initialReservedFor,
  onClose,
  onSave,
  onChangeVersion,
  suggestedPrices = [],
}: Props) {
  const [price, setPrice] = useState(initialPrice != null ? priceText(initialPrice) : '');
  const [forTrade, setForTrade] = useState(initialForTrade);
  const [reserved, setReserved] = useState(Math.min(initialReserved, initialForTrade, quantity));
  const [reservedFor, setReservedFor] = useState(initialReservedFor ?? '');

  const url = tradeckUrl(printing);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet}>
          <Text style={styles.title}>{printing.name}</Text>
          <Text style={styles.meta}>
            {[printing.editionTitle, `#${printing.number}`, printing.saga].filter(Boolean).join(' · ')}
          </Text>

          <Text style={styles.label}>Precio (ARS)</Text>
          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            placeholder="Sin precio"
            placeholderTextColor={colors.muted}
            value={price}
            onChangeText={setPrice}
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

          <View style={styles.tradeRow}>
            <Text style={styles.label}>Ofrecer para cambio/venta</Text>
            <Stepper
              value={forTrade}
              onChange={(q) => {
                const next = Math.max(0, Math.min(quantity, q));
                setForTrade(next);
                setReserved((r) => Math.min(r, next));
              }}
            />
          </View>

          {forTrade > 0 ? (
            <View style={styles.tradeRow}>
              <Text style={styles.label}>Reservadas</Text>
              <Stepper value={reserved} onChange={(q) => setReserved(Math.max(0, Math.min(forTrade, quantity, q)))} />
            </View>
          ) : null}
          {reserved > 0 ? (
            <TextInput
              style={styles.input}
              placeholder="Para quién (solo lo ves vos)"
              placeholderTextColor={colors.muted}
              value={reservedFor}
              onChangeText={setReservedFor}
            />
          ) : null}

          {onChangeVersion ? (
            <Pressable onPress={onChangeVersion}>
              <Text style={styles.link}>Cambiar versión…</Text>
            </Pressable>
          ) : null}

          {url ? (
            <Pressable onPress={() => Linking.openURL(url)}>
              <Text style={styles.link}>Ver precios en Tradeck (CLP) ↗</Text>
            </Pressable>
          ) : null}

          <View style={styles.actions}>
            <Pressable onPress={onClose} style={styles.button}>
              <Text style={styles.cancel}>Cancelar</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const parsed = parsePrice(price);
                if (price.trim() && parsed === null) return Alert.alert('Precio inválido', 'Usá un formato como 2.000 o 2.000,50.');
                onSave({
                  price: parsed,
                  for_trade: forTrade,
                  reserved,
                  reserved_for: reserved > 0 ? reservedFor.trim() || null : null,
                });
              }}
              style={[styles.button, styles.primary]}>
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
  meta: { color: colors.muted },
  label: { color: colors.text, fontSize: 15 },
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
  tradeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600', paddingVertical: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 6 },
  button: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10 },
  primary: { backgroundColor: colors.accent },
  cancel: { color: colors.muted, fontSize: 16 },
  save: { color: colors.bg, fontSize: 16, fontWeight: '700' },
});
