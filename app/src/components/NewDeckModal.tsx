import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { defaultDeckName, shortFormatName } from '../lib/deckFormat';
import type { Format } from '../lib/matcher';
import { colors } from '../lib/theme';

export type NewDeckConfig = {
  name: string;
  formatId: string | null;
  race: string | null;
};

type Props = {
  formats: Format[];
  creating?: boolean;
  onCreate: (config: NewDeckConfig) => void;
  onClose: () => void;
};

/** Flujo guiado para crear un mazo: Paso 1 Formato → Paso 2 Raza y nombre → Armar cartas. */
export function NewDeckModal({ formats, creating, onCreate, onClose }: Props) {
  const [step, setStep] = useState<'format' | 'race'>(formats.length ? 'format' : 'race');
  const [selectedFormat, setSelectedFormat] = useState<Format | null>(null);
  const [selectedRace, setSelectedRace] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');

  const suggestedName = defaultDeckName(selectedFormat, selectedRace);
  const canCreate = !creating && (selectedFormat ? Boolean(selectedRace) : Boolean((customName || '').trim()));

  function pickFormat(format: Format | null) {
    setSelectedFormat(format);
    setSelectedRace(null);
    setStep('race');
  }

  function submit() {
    if (!canCreate) return;
    const finalName = customName.trim() || suggestedName;
    onCreate({
      name: finalName,
      formatId: selectedFormat?.id ?? null,
      race: selectedFormat ? selectedRace : null,
    });
  }

  return (
    <Modal
      visible
      animationType="slide"
      transparent
      onRequestClose={() => {
        if (!creating) onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.topRow}>
            {step === 'race' && formats.length ? (
              <Pressable onPress={() => setStep('format')} disabled={creating} hitSlop={8} style={styles.backBtn}>
                <Ionicons name="arrow-back" size={20} color={colors.accent} />
                <Text style={styles.backTxt}>Formato</Text>
              </Pressable>
            ) : (
              <Text style={styles.stepTag}>{formats.length ? 'Paso 1 de 2' : 'Nuevo mazo'}</Text>
            )}
            <Pressable onPress={onClose} disabled={creating} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>

          {step === 'format' ? (
            <>
              <Text style={styles.title}>Elegí el formato</Text>
              <Text style={styles.subtitle}>Primero definí las reglas; después elegís la raza y las cartas.</Text>
              <ScrollView contentContainerStyle={styles.list}>
                {formats.map((f) => (
                  <Pressable
                    key={f.id}
                    style={({ pressed }) => [styles.optionCard, pressed && { opacity: 0.75 }]}
                    onPress={() => pickFormat(f)}
                  >
                    <View style={styles.optionBody}>
                      <Text style={styles.optionTitle}>{shortFormatName(f)}</Text>
                      <Text style={styles.optionSub}>{f.name}</Text>
                      <Text style={styles.optionMeta}>
                        {f.deckSize} cartas · mín. {f.minAllies} Aliados · {f.races.length} razas
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                  </Pressable>
                ))}
                <Pressable
                  style={({ pressed }) => [styles.optionCard, styles.freeCard, pressed && { opacity: 0.75 }]}
                  onPress={() => pickFormat(null)}
                >
                  <View style={styles.optionBody}>
                    <Text style={styles.optionTitle}>Sin formato</Text>
                    <Text style={styles.optionSub}>Lista libre sin validación de banlist ni raza</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              </ScrollView>
            </>
          ) : (
            <>
              <Text style={styles.title}>{selectedFormat ? 'Elegí la raza' : 'Nombre del mazo'}</Text>
              {selectedFormat ? (
                <Text style={styles.subtitle}>
                  {shortFormatName(selectedFormat)} · Al crear se abren las cartas legales para esta raza.
                </Text>
              ) : (
                <Text style={styles.subtitle}>Mazo sin formato ni restricciones de raza.</Text>
              )}

              {selectedFormat ? (
                <ScrollView contentContainerStyle={styles.raceGrid}>
                  {selectedFormat.races.map((r) => {
                    const active = selectedRace === r;
                    const saga = selectedFormat.raceToSaga?.[r];
                    return (
                      <Pressable
                        key={r}
                        style={[styles.raceCard, active && styles.raceCardActive]}
                        onPress={() => setSelectedRace(r)}
                        disabled={creating}
                      >
                        <Text style={[styles.raceName, active && styles.raceNameActive]}>{r}</Text>
                        {saga ? <Text style={styles.raceSaga}>{saga}</Text> : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.footer}>
                <Text style={styles.inputLabel}>Nombre del mazo {selectedFormat ? '(opcional)' : ''}</Text>
                <TextInput
                  style={styles.input}
                  value={customName}
                  onChangeText={setCustomName}
                  placeholder={selectedFormat ? suggestedName : 'Ej. Faraón control'}
                  placeholderTextColor={colors.muted}
                  editable={!creating}
                  onSubmitEditing={submit}
                  returnKeyType="done"
                />
                <Pressable
                  style={[styles.cta, !canCreate && { opacity: 0.45 }]}
                  disabled={!canCreate}
                  onPress={submit}
                >
                  {creating ? (
                    <ActivityIndicator size="small" color={colors.bg} />
                  ) : (
                    <Text style={styles.ctaTxt}>
                      {selectedFormat ? 'Crear y elegir cartas' : 'Crear mazo'}
                    </Text>
                  )}
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: colors.bg,
    padding: 16,
    gap: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backTxt: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  stepTag: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  subtitle: { color: colors.muted, fontSize: 13 },
  list: { gap: 8, paddingVertical: 4 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  freeCard: { borderStyle: 'dashed' },
  optionBody: { flex: 1, gap: 2 },
  optionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  optionSub: { color: colors.muted, fontSize: 13 },
  optionMeta: { color: colors.accent, fontSize: 12, marginTop: 2 },
  raceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 4 },
  raceCard: {
    width: '48%',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    gap: 2,
  },
  raceCardActive: {
    borderColor: colors.accent,
    backgroundColor: '#362717',
  },
  raceName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  raceNameActive: { color: colors.accent, fontWeight: '700' },
  raceSaga: { color: colors.muted, fontSize: 11 },
  footer: { gap: 8, paddingTop: 6, borderTopWidth: 1, borderColor: colors.border },
  inputLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  input: {
    backgroundColor: colors.card,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 15,
  },
  cta: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaTxt: { color: colors.bg, fontSize: 16, fontWeight: '700' },
});
