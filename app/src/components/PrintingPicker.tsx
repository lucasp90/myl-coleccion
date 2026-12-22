import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { otherPrintings } from '../lib/catalog';
import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { CardImage } from './CardImage';

type Props = {
  current: Printing | null;
  candidates: Printing[];
  onPick: (p: Printing) => void;
  onClose: () => void;
};

/** Permite corregir la carta detectada: otras candidatas o la misma carta en otra edición. */
export function PrintingPicker({ current, candidates, onPick, onClose }: Props) {
  if (!current) return null;
  const seen = new Set<number>();
  const options = [...otherPrintings(current), ...candidates].filter((p) => !seen.has(p.id) && seen.add(p.id));
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>¿Cuál es tu carta?</Text>
          <FlatList
            data={options}
            numColumns={3}
            keyExtractor={(p) => String(p.id)}
            columnWrapperStyle={{ gap: 8 }}
            contentContainerStyle={{ gap: 8 }}
            renderItem={({ item }) => (
              <Pressable
                style={[styles.option, item.id === current.id && styles.selected]}
                onPress={() => onPick(item)}>
                <CardImage key={item.id} printing={item} style={styles.img} contentFit="contain" />
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.ed} numberOfLines={2}>
                  {item.editionTitle} #{item.number}
                </Text>
              </Pressable>
            )}
          />
          <Pressable style={styles.close} onPress={onClose}>
            <Text style={styles.closeTxt}>Cerrar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: { maxHeight: '85%', backgroundColor: colors.bg, padding: 12, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 10 },
  option: { flex: 1 / 3, padding: 4, borderRadius: 8, borderWidth: 2, borderColor: 'transparent' },
  selected: { borderColor: colors.accent },
  img: { width: '100%', aspectRatio: 512 / 735, borderRadius: 6 },
  name: { color: colors.text, fontSize: 12, fontWeight: '600', marginTop: 4 },
  ed: { color: colors.muted, fontSize: 11 },
  close: { padding: 14, alignItems: 'center' },
  closeTxt: { color: colors.accent, fontSize: 16, fontWeight: '600' },
});
