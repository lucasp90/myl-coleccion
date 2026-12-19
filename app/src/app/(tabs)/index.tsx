import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Switch, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardRow, Stepper } from '../../components/CardRow';
import { PrintingPicker } from '../../components/PrintingPicker';
import { getMatcher, getPrinting } from '../../lib/catalog';
import type { Match } from '../../lib/matcher';
import { usePending, type PendingItem } from '../../lib/pending';
import { identify, isConfident } from '../../lib/scanner';
import { addToCollection, removeFromCollection } from '../../lib/supabase';
import { colors } from '../../lib/theme';

const AUTO_INTERVAL_MS = 1200;

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const focused = useIsFocused();
  const { items, mode, setMode, add, setQuantity, replace, subtract } = usePending();
  const sign = mode === 'remove' ? '−1' : '+1';

  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suggestions, setSuggestions] = useState<Match[]>([]);
  const [message, setMessage] = useState('Apuntá a la carta completa y tocá Escanear');
  const [editing, setEditing] = useState<PendingItem | null>(null);
  const lastAdded = useRef<number | null>(null);
  const scanning = useRef(false);

  useEffect(() => {
    // Construye el índice del catálogo en segundo plano al abrir la app.
    const t = setTimeout(() => {
      getMatcher();
      setReady(true);
    }, 50);
    return () => clearTimeout(t);
  }, []);

  const scan = useCallback(
    async (automatic: boolean) => {
      if (!camera.current || scanning.current) return;
      scanning.current = true;
      setBusy(true);
      try {
        const photo = await camera.current.takePictureAsync({ quality: 0.8, shutterSound: false });
        const { matches } = await identify(photo.uri, 6);
        if (!matches.length) {
          lastAdded.current = null;
          setSuggestions([]);
          setMessage('No reconocí la carta. Acercate o mejorá la luz.');
          return;
        }
        const top = matches[0];
        if (automatic) {
          if (!isConfident(matches)) {
            // Si el arte ya sumado sigue empatado (letra no leída), no es un cambio de carta.
            if (!matches.some((m) => m.printing.id === lastAdded.current && m.score === top.score)) lastAdded.current = null;
            setMessage('Buscando…');
            return;
          }
          // En modo ráfaga, una misma carta solo se suma una vez hasta que cambie la imagen.
          if (lastAdded.current === top.printing.id) return;
          lastAdded.current = top.printing.id;
          add(top.printing, matches.map((m) => m.printing));
          Vibration.vibrate(60);
          setMessage(`${sign} ${top.printing.name} (${top.printing.editionTitle})`);
        } else {
          setSuggestions(matches);
          setMessage(isConfident(matches) ? 'Tocá la carta para sumarla' : '¿Es alguna de estas?');
        }
      } catch (e) {
        setMessage(`Error al escanear: ${(e as Error).message}`);
      } finally {
        scanning.current = false;
        setBusy(false);
      }
    },
    [add, sign],
  );

  useEffect(() => {
    if (!auto || !focused || !ready) return;
    const id = setInterval(() => scan(true), AUTO_INTERVAL_MS);
    return () => clearInterval(id);
  }, [auto, focused, ready, scan]);

  async function save() {
    if (!items.length) return;
    const adds = items.filter((i) => !i.remove);
    const removes = items.filter((i) => i.remove);
    const rows = (list: PendingItem[]) => list.map((i) => ({ printing_id: i.printing.id, quantity: i.quantity }));
    const count = (list: PendingItem[]) => list.reduce((n, i) => n + i.quantity, 0);
    setSaving(true);
    try {
      const done: string[] = [];
      if (adds.length) {
        await addToCollection(rows(adds));
        subtract(adds);
        done.push(`Se sumaron ${count(adds)} cartas.`);
      }
      if (removes.length) {
        const missing = await removeFromCollection(rows(removes));
        subtract(removes);
        const absent = missing.reduce((n, m) => n + m.missing, 0);
        done.push(`Se quitaron ${count(removes) - absent} cartas.`);
        if (missing.length) {
          const names = missing.map((m) => {
            const p = getPrinting(m.printing_id);
            return `• ${p ? `${p.name} (${p.editionTitle})` : m.printing_id}: ${m.missing}`;
          });
          done.push(`No estaban en tu colección:\n${names.join('\n')}`);
        }
      }
      setSuggestions([]);
      Alert.alert('Colección actualizada', done.join('\n\n'));
    } catch (e) {
      Alert.alert('No se pudo guardar', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!permission) return <View style={styles.container} />;

  const addCount = items.reduce((n, i) => n + (i.remove ? 0 : i.quantity), 0);
  const removeCount = items.reduce((n, i) => n + (i.remove ? i.quantity : 0), 0);

  function changeMode(next: typeof mode) {
    setMode(next);
    setSuggestions([]);
    lastAdded.current = null;
    setMessage(next === 'remove' ? 'Modo quitar: las cartas que escanees se restan de tu colección' : 'Apuntá a la carta y tocá Escanear');
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.cameraBox}>
        {!permission.granted ? (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Text style={styles.text}>Necesito permiso para usar la cámara.</Text>
            <Pressable style={styles.primary} onPress={requestPermission}>
              <Text style={styles.primaryTxt}>Dar permiso</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {focused && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" />}
            <View pointerEvents="none" style={[styles.frame, mode === 'remove' && { borderColor: colors.danger }]} />
            <View style={styles.overlayTop}>
              <Text style={styles.overlayTxt} numberOfLines={2}>
                {ready ? message : 'Cargando catálogo…'}
              </Text>
            </View>
            <View style={styles.controls}>
              <View style={styles.autoBox}>
                <Text style={styles.text}>Ráfaga</Text>
                <Switch
                  value={auto}
                  onValueChange={(v) => {
                    setAuto(v);
                    setSuggestions([]);
                    lastAdded.current = null;
                    setMessage(v ? 'Pasá las cartas de a una frente a la cámara' : 'Apuntá a la carta y tocá Escanear');
                  }}
                  trackColor={{ true: colors.accent }}
                />
              </View>
              {!auto && (
                <Pressable style={styles.shutter} onPress={() => scan(false)} disabled={!ready || busy}>
                  {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={styles.primaryTxt}>Escanear</Text>}
                </Pressable>
              )}
              {auto && busy && <ActivityIndicator color={colors.accent} />}
            </View>
          </>
        )}
      </View>

      {suggestions.length > 0 && (
        <FlatList
          horizontal
          style={styles.suggestions}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 8 }}
          data={suggestions}
          keyExtractor={(m) => String(m.printing.id)}
          renderItem={({ item, index }) => (
            <Pressable
              style={[styles.suggestion, index === 0 && styles.suggestionTop]}
              onPress={() => {
                add(item.printing, suggestions.map((m) => m.printing));
                setSuggestions([]);
                setMessage(`${sign} ${item.printing.name}`);
              }}>
              <Text style={styles.suggestionName} numberOfLines={1}>
                {item.printing.name}
              </Text>
              <Text style={styles.suggestionEd} numberOfLines={1}>
                {item.printing.editionTitle} #{item.printing.number}
              </Text>
            </Pressable>
          )}
        />
      )}

      <View style={styles.pendingHeader}>
        <View style={styles.modes}>
          {(['add', 'remove'] as const).map((m) => (
            <Pressable
              key={m}
              style={[styles.mode, mode === m && { backgroundColor: m === 'remove' ? colors.danger : colors.accent }]}
              onPress={() => changeMode(m)}>
              <Text style={[styles.modeTxt, mode === m && { color: colors.bg }]}>
                {m === 'add' ? `Agregar (${addCount})` : `Quitar (${removeCount})`}
              </Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={[styles.primary, !items.length && { opacity: 0.4 }]} onPress={save} disabled={!items.length || saving}>
          {saving ? <ActivityIndicator color={colors.bg} /> : <Text style={styles.primaryTxt}>Guardar</Text>}
        </Pressable>
      </View>
      <FlatList
        style={styles.list}
        contentContainerStyle={{ gap: 6, padding: 8 }}
        data={items}
        keyExtractor={(i) => i.key}
        ListEmptyComponent={<Text style={styles.empty}>Las cartas escaneadas aparecen acá. Tocá una para cambiar la edición.</Text>}
        renderItem={({ item }) => (
          <CardRow
            printing={item.printing}
            onPress={() => !saving && setEditing(item)}
            subtitle={item.remove ? 'Se quita de la colección' : undefined}
            danger={item.remove}
            right={<Stepper value={item.quantity} onChange={(q) => !saving && setQuantity(item.key, q)} />}
          />
        )}
      />

      <PrintingPicker
        current={editing?.printing ?? null}
        candidates={editing?.candidates ?? []}
        onClose={() => setEditing(null)}
        onPick={(p) => {
          if (editing) replace(editing.key, p);
          setEditing(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: 16 },
  text: { color: colors.text },
  cameraBox: { height: '48%', backgroundColor: '#000', overflow: 'hidden' },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '8%',
    height: '84%',
    aspectRatio: 63 / 88,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: 12,
  },
  overlayTop: { position: 'absolute', top: 8, left: 8, right: 8, backgroundColor: '#000a', borderRadius: 8, padding: 8 },
  overlayTxt: { color: colors.text, textAlign: 'center' },
  controls: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  autoBox: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#000a', borderRadius: 20, paddingLeft: 12 },
  shutter: { backgroundColor: colors.accent, paddingVertical: 14, paddingHorizontal: 28, borderRadius: 30 },
  primary: { backgroundColor: colors.accent, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 8 },
  primaryTxt: { color: colors.bg, fontWeight: '700', fontSize: 16 },
  suggestions: { flexGrow: 0, paddingVertical: 8 },
  suggestion: { backgroundColor: colors.card, borderRadius: 8, padding: 8, width: 160, borderWidth: 1, borderColor: colors.border },
  suggestionTop: { borderColor: colors.accent },
  suggestionName: { color: colors.text, fontWeight: '600' },
  suggestionEd: { color: colors.muted, fontSize: 12 },
  pendingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  modes: { flexDirection: 'row', borderRadius: 8, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  mode: { paddingVertical: 8, paddingHorizontal: 12 },
  modeTxt: { color: colors.text, fontWeight: '600' },
  list: { flex: 1 },
  empty: { color: colors.muted, textAlign: 'center', marginTop: 16, paddingHorizontal: 24 },
});
