import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Match, Printing } from '../lib/matcher';
import { identify, isConfident } from '../lib/scanner';
import { colors } from '../lib/theme';
import { CardRow } from './CardRow';

type Props = { title: string; onAdd: (printing: Printing) => Promise<void>; onClose: () => void };

/** Escanea cartas de a una para sumarlas a una lista (no a la colección). */
export function DeckScanner({ title, onAdd, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<Match[]>([]);
  const [message, setMessage] = useState('Apuntá a la carta completa y tocá Escanear');

  async function add(printing: Printing) {
    try {
      await onAdd(printing);
      Vibration.vibrate(60);
      setSuggestions([]);
      setMessage(`+1 ${printing.name} (${printing.editionTitle})`);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }

  async function scan() {
    if (!camera.current || busy) return;
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      const { matches } = await identify(photo.uri, 6);
      if (!matches.length) {
        setSuggestions([]);
        setMessage('No reconocí la carta. Acercate o mejorá la luz.');
      } else if (isConfident(matches)) {
        await add(matches[0].printing);
      } else {
        setSuggestions(matches);
        setMessage('¿Es alguna de estas? Tocala para sumarla.');
      }
    } catch (e) {
      setMessage(`Error al escanear: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.top}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.link}>Listo</Text>
          </Pressable>
        </View>
        <View style={styles.cameraBox}>
          {!permission ? null : !permission.granted ? (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <Text style={styles.text}>Necesito permiso para usar la cámara.</Text>
              <Pressable style={styles.primary} onPress={requestPermission}>
                <Text style={styles.primaryTxt}>Dar permiso</Text>
              </Pressable>
            </View>
          ) : (
            <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" />
          )}
        </View>
        <Text style={styles.text}>{message}</Text>
        <Pressable style={[styles.primary, busy && { opacity: 0.5 }]} onPress={scan} disabled={busy || !permission?.granted}>
          {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={styles.primaryTxt}>Escanear</Text>}
        </Pressable>
        <FlatList
          style={styles.list}
          data={suggestions}
          keyExtractor={(m) => String(m.printing.id)}
          contentContainerStyle={{ gap: 6 }}
          renderItem={({ item }) => <CardRow printing={item.printing} onPress={() => add(item.printing)} />}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 12, gap: 8 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', flex: 1 },
  link: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  cameraBox: { height: '45%', borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 16 },
  text: { color: colors.text, textAlign: 'center' },
  primary: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24, alignItems: 'center' },
  primaryTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  list: { flex: 1 },
});
