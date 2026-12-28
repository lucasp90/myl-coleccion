import * as Sharing from 'expo-sharing';
import { useCallback, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { lotRaces, lotText, lotTotals, proposeLot, type LotItem, type LotSource } from '../lib/lot';
import { colors } from '../lib/theme';
import { formatPrice, parsePrice } from './CardDetail';
import { CardImage } from './CardImage';

type Props = { rows: LotSource[]; onClose: () => void };

/** Arma un lote por raza con las cartas disponibles y lo comparte como texto o imagen. No se guarda. */
export function LotBuilder({ rows, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const races = useMemo(() => lotRaces(rows), [rows]);
  const [race, setRace] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [bulk, setBulk] = useState('');
  const [showPrices, setShowPrices] = useState(true);
  const [settled, setSettled] = useState<Set<number>>(new Set());
  const [sharing, setSharing] = useState(false);
  const imageRef = useRef<ComponentRef<typeof View>>(null);

  const proposed = useMemo(() => (race ? proposeLot(rows, race) : []), [rows, race]);
  const items = useMemo(() => proposed.filter((i) => !excluded.has(i.printing.id)), [proposed, excluded]);
  const totals = lotTotals(items);
  const bulkPrice = parsePrice(bulk);
  const bulkInvalid = Boolean(bulk.trim()) && bulkPrice === null;
  const loading = items.some((i) => !settled.has(i.printing.id));

  const markSettled = useCallback((id: number) => {
    setSettled((s) => (s.has(id) ? s : new Set(s).add(id)));
  }, []);

  function pickRace(r: string) {
    setRace(r);
    setTitle(`Base ${r}`);
    setExcluded(new Set());
  }

  function toggle(id: number) {
    setExcluded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const name = title.trim() || `Base ${race}`;

  function check() {
    if (bulkInvalid) {
      Alert.alert('Precio inválido', 'Usá un formato como 20.000 o 20.000,50.');
      return false;
    }
    return true;
  }

  function sendText() {
    if (check()) Share.share({ message: lotText(name, items, bulkPrice, showPrices) });
  }

  async function sendImage() {
    if (!check() || !imageRef.current) return;
    setSharing(true);
    try {
      const uri = await captureRef(imageRef, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: name });
    } catch (e) {
      Alert.alert('No se pudo generar la imagen', (e as Error).message);
    } finally {
      setSharing(false);
    }
  }

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { marginTop: insets.top + 24, paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.top}>
            <Text style={styles.title}>Armar lote</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.link}>Cerrar</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.body} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            {races.length ? (
              <View style={styles.chips}>
                {races.map((r) => (
                  <Pressable key={r.race} onPress={() => pickRace(r.race)} style={[styles.chip, race === r.race && styles.chipActive]}>
                    <Text style={[styles.chipText, race === r.race && styles.chipTextActive]}>
                      {r.race} ({r.copies})
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.meta}>No tenés aliados ofrecidos sin reservar.</Text>
            )}

            {race ? (
              <>
                <TextInput
                  style={styles.input}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Título"
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.meta}>Tocá una carta para sacarla o volver a ponerla.</Text>
                <View style={styles.list}>
                  {proposed.map((i) => (
                    <Item key={i.printing.id} item={i} out={excluded.has(i.printing.id)} onPress={() => toggle(i.printing.id)} />
                  ))}
                </View>
                <Text style={styles.summary}>
                  {totals.copies} {totals.copies === 1 ? 'carta' : 'cartas'}
                  {totals.sum ? ` · Suma ${formatPrice(totals.sum)}` : ''}
                  {totals.unpriced ? ` · ${totals.unpriced} sin precio` : ''}
                </Text>
                <TextInput
                  style={[styles.input, bulkInvalid && { borderColor: colors.danger }]}
                  value={bulk}
                  onChangeText={setBulk}
                  keyboardType="decimal-pad"
                  placeholder="Precio por todo (ARS)"
                  placeholderTextColor={colors.muted}
                />
                <View style={styles.row}>
                  <Text style={styles.label}>Mostrar precio de cada carta</Text>
                  <Switch
                    value={showPrices}
                    onValueChange={setShowPrices}
                    trackColor={{ true: colors.accent, false: colors.border }}
                    thumbColor={colors.text}
                  />
                </View>

                <Text style={styles.heading}>Vista previa de la imagen</Text>
                <View ref={imageRef} collapsable={false} style={styles.image}>
                  <Text style={styles.imageTitle}>{name}</Text>
                  <View style={styles.grid}>
                    {items.map((i) => (
                      <View key={i.printing.id} style={styles.cell}>
                        <CardImage
                          printing={i.printing}
                          style={styles.thumb}
                          contentFit="cover"
                          onSettled={() => markSettled(i.printing.id)}
                        />
                        {i.available > 1 ? <Text style={styles.badge}>x{i.available}</Text> : null}
                        {showPrices && i.price != null ? <Text style={styles.cellPrice}>{formatPrice(i.price)}</Text> : null}
                      </View>
                    ))}
                  </View>
                  <View style={styles.imageFooter}>
                    {totals.sum && (bulkPrice == null || bulkPrice < totals.sum) ? (
                      <Text style={[styles.imageSum, bulkPrice != null && styles.struck]}>
                        {bulkPrice == null ? 'Total' : 'Suma'} {formatPrice(totals.sum)}
                      </Text>
                    ) : null}
                    {bulkPrice != null ? <Text style={styles.imageBulk}>Precio por todo: {formatPrice(bulkPrice)}</Text> : null}
                  </View>
                </View>
              </>
            ) : null}
          </ScrollView>
          {race ? (
            <View style={styles.actions}>
              <Pressable onPress={sendText} disabled={!items.length} style={[styles.button, styles.secondary]}>
                <Text style={styles.secondaryTxt}>Enviar texto</Text>
              </Pressable>
              <Pressable
                onPress={sendImage}
                disabled={!items.length || loading || sharing}
                style={[styles.button, styles.primary, (!items.length || loading || sharing) && { opacity: 0.5 }]}>
                <Text style={styles.primaryTxt}>{loading ? 'Cargando imágenes…' : sharing ? 'Generando…' : 'Enviar imagen'}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function Item({ item, out, onPress }: { item: LotItem; out: boolean; onPress: () => void }) {
  const p = item.printing;
  return (
    <Pressable onPress={onPress} style={[styles.item, out && { opacity: 0.4 }]}>
      <Text style={styles.itemCheck}>{out ? '○' : '✓'}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.itemName} numberOfLines={1}>
          {item.available}x {p.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[p.type, p.editionTitle, `#${p.number}`].join(' · ')}
        </Text>
      </View>
      <Text style={styles.meta}>{item.price != null ? formatPrice(item.price) : 'Sin precio'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { flexShrink: 1, backgroundColor: colors.bg, padding: 12, gap: 10, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  body: { flexGrow: 0 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 6 },
  meta: { color: colors.muted, fontSize: 12 },
  label: { color: colors.text, fontSize: 15, flex: 1 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  summary: { color: colors.text, fontSize: 15, fontWeight: '600' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, borderColor: colors.accent, paddingVertical: 6, paddingHorizontal: 12 },
  chipActive: { backgroundColor: colors.accent },
  chipText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: colors.bg },
  list: { gap: 4 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    backgroundColor: colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  itemCheck: { color: colors.accent, fontSize: 18, width: 18, textAlign: 'center' },
  itemName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  image: { backgroundColor: colors.card, borderRadius: 12, padding: 12, gap: 10, borderWidth: 1, borderColor: colors.border },
  imageTitle: { color: colors.accent, fontSize: 22, fontWeight: '800', textAlign: 'center' },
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
  cellPrice: { color: colors.text, fontSize: 11, fontWeight: '600', marginTop: 2 },
  imageFooter: { alignItems: 'center', gap: 2 },
  imageSum: { color: colors.muted, fontSize: 16 },
  struck: { textDecorationLine: 'line-through' },
  imageBulk: { color: colors.accent, fontSize: 22, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
  primary: { backgroundColor: colors.accent },
  primaryTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  secondary: { borderWidth: 1, borderColor: colors.accent },
  secondaryTxt: { color: colors.accent, fontSize: 16, fontWeight: '700' },
});
