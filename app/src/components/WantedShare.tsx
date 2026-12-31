import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { shareViewAsImage } from '../lib/shareImage';
import { colors } from '../lib/theme';
import { wantedCopies, wantedText, type WantedItem } from '../lib/wanted';
import { CardGrid } from './CardGrid';

type Props = {
  items: WantedItem[];
  onClose: () => void;
  heading?: string;
  defaultTitle?: string;
  /** Texto a enviar con el título elegido; por defecto, la lista de buscadas. */
  text?: (title: string) => string;
  footer?: string;
  /** Algo más en la imagen, entre el título y la grilla (la portada y las estadísticas del mazo). */
  header?: ReactNode;
  /** `false` mientras el encabezado todavía carga una imagen: no se puede enviar la imagen hasta que esté. */
  headerReady?: boolean;
};

/** Comparte cartas (buscadas, un mazo) como texto o como imagen con la grilla de miniaturas. */
export function WantedShare({ items, onClose, heading = 'Compartir buscadas', defaultTitle = 'Busco', text, footer, header, headerReady = true }: Props) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState(defaultTitle);
  const [settled, setSettled] = useState<Set<number>>(new Set());
  const [sharing, setSharing] = useState(false);
  const imageRef = useRef<ComponentRef<typeof View>>(null);

  const name = title.trim() || defaultTitle;
  const copies = wantedCopies(items);
  const loading = !headerReady || items.some((i) => !settled.has(i.printing.id));

  const markSettled = useCallback((id: number) => {
    setSettled((s) => (s.has(id) ? s : new Set(s).add(id)));
  }, []);

  async function sendImage() {
    setSharing(true);
    try {
      await shareViewAsImage(imageRef, name);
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
            <Text style={styles.title}>{heading}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.link}>Cerrar</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.body} contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="Título"
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.heading}>Vista previa de la imagen</Text>
            <View ref={imageRef} collapsable={false} style={styles.image}>
              <Text style={styles.imageTitle}>{name}</Text>
              {header}
              <CardGrid items={items.map((i) => ({ printing: i.printing, count: i.quantity }))} onSettled={markSettled} />
              <Text style={styles.imageFooter}>
                {footer ?? `${copies} ${copies === 1 ? 'carta' : 'cartas'}`}
              </Text>
            </View>
          </ScrollView>
          <View style={styles.actions}>
            <Pressable onPress={() => Share.share({ message: text ? text(name) : wantedText(name, items) })} style={[styles.button, styles.secondary]}>
              <Text style={styles.secondaryTxt}>Enviar texto</Text>
            </Pressable>
            <Pressable
              onPress={sendImage}
              disabled={loading || sharing}
              style={[styles.button, styles.primary, (loading || sharing) && { opacity: 0.5 }]}>
              <Text style={styles.primaryTxt}>{loading ? 'Cargando imágenes…' : sharing ? 'Generando…' : 'Enviar imagen'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { flexShrink: 1, backgroundColor: colors.bg, padding: 12, gap: 10, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  body: { flexGrow: 0 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 6 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 16,
  },
  image: { backgroundColor: colors.card, borderRadius: 12, padding: 12, gap: 10, borderWidth: 1, borderColor: colors.border },
  imageTitle: { color: colors.accent, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  imageFooter: { color: colors.muted, fontSize: 16, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
  primary: { backgroundColor: colors.accent },
  primaryTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  secondary: { borderWidth: 1, borderColor: colors.accent },
  secondaryTxt: { color: colors.accent, fontSize: 16, fontWeight: '700' },
});
