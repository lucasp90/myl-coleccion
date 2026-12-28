import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import changelog from '../../changelog.json';
import { colors } from '../lib/theme';

export type Release = { version: string; date: string; changes: string[] };

export const releases = changelog as Release[];
export const appVersion = Constants.expoConfig?.version ?? '';

const SEEN_KEY = 'whats-new:seen';

/** Muestra una vez las novedades de la versión instalada. */
export function WhatsNewOnUpdate() {
  const [release, setRelease] = useState<Release | null>(null);

  useEffect(() => {
    const current = releases.find((r) => r.version === appVersion);
    if (!current) return;
    AsyncStorage.getItem(SEEN_KEY).then((seen) => {
      if (seen !== appVersion) setRelease(current);
    });
  }, []);

  const close = () => {
    setRelease(null);
    AsyncStorage.setItem(SEEN_KEY, appVersion);
  };

  return release ? <WhatsNew releases={[release]} title={`Novedades de la v${release.version}`} onClose={close} /> : null;
}

export function WhatsNew({ releases: list, title, onClose }: { releases: Release[]; title: string; onClose: () => void }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          <ScrollView contentContainerStyle={styles.list}>
            {list.map((r) => (
              <View key={r.version} style={styles.release}>
                {list.length > 1 ? (
                  <Text style={styles.version}>
                    v{r.version} <Text style={styles.date}>· {r.date.split('-').reverse().join('/')}</Text>
                  </Text>
                ) : null}
                {r.changes.map((c) => (
                  <Text key={c} style={styles.change}>
                    • {c}
                  </Text>
                ))}
              </View>
            ))}
          </ScrollView>
          <Pressable onPress={onClose} style={styles.button}>
            <Text style={styles.buttonText}>Listo</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: 24 },
  sheet: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 18,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    maxHeight: '80%',
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  list: { gap: 14 },
  release: { gap: 6 },
  version: { color: colors.accent, fontWeight: '700' },
  date: { color: colors.muted, fontWeight: '400' },
  change: { color: colors.text, lineHeight: 20 },
  button: { alignSelf: 'flex-end', backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 8 },
  buttonText: { color: colors.bg, fontWeight: '700' },
});
