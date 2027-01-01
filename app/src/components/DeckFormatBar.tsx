import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { basicGoldsInDeck, type DeckValidationResult } from '../lib/deckFormat';
import type { DeckItem } from '../lib/deck';
import type { Format, Printing } from '../lib/matcher';
import { colors } from '../lib/theme';

type Props = {
  formats: Format[];
  formatId: string | null;
  race: string | null;
  initialGoldId: number | null;
  items: DeckItem[];
  validation: DeckValidationResult | null;
  disabled?: boolean;
  onSelectFormat: (formatId: string | null) => void;
  onSelectRace: (race: string | null) => void;
  onSelectInitialGold: (printingId: number | null) => void;
};

const SHORT_FORMAT_NAME: Record<string, string> = {
  'pb-racial-edicion': 'PB Edición',
  'pb-racial-libre': 'PB Libre',
  'pe-racial-edicion': 'PE Edición',
  'pe-racial-libre': 'PE Libre',
};

const MAX_COLLAPSED_ERRORS = 4;

export function DeckFormatBar({
  formats,
  formatId,
  race,
  initialGoldId,
  items,
  validation,
  disabled,
  onSelectFormat,
  onSelectRace,
  onSelectInitialGold,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!formats.length) return null;

  const activeFormat = formats.find((f) => f.id === formatId) ?? null;
  const basicGolds: Printing[] = activeFormat ? basicGoldsInDeck(items) : [];
  const errors = validation?.errors ?? [];
  const shownErrors = expanded ? errors : errors.slice(0, MAX_COLLAPSED_ERRORS);
  const hiddenCount = errors.length - shownErrors.length;

  return (
    <View style={styles.box}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip
          label="Sin formato"
          active={!formatId}
          disabled={disabled}
          onPress={() => onSelectFormat(null)}
        />
        {formats.map((f) => (
          <Chip
            key={f.id}
            label={SHORT_FORMAT_NAME[f.id] ?? f.name}
            active={formatId === f.id}
            disabled={disabled}
            onPress={() => onSelectFormat(f.id)}
          />
        ))}
      </ScrollView>

      {activeFormat ? (
        <>
          <View style={styles.row}>
            <Text style={styles.label}>Raza</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {activeFormat.races.map((r) => (
                <Chip
                  key={r}
                  label={r}
                  active={race === r}
                  disabled={disabled}
                  onPress={() => onSelectRace(race === r ? null : r)}
                />
              ))}
            </ScrollView>
          </View>

          <View style={styles.row}>
            <Text style={styles.label}>Oro Inicial</Text>
            {basicGolds.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {basicGolds.map((g) => (
                  <Chip
                    key={g.id}
                    label={`${g.name}${g.editionTitle ? ` (${g.editionTitle})` : ''}`}
                    active={initialGoldId === g.id}
                    disabled={disabled}
                    onPress={() => onSelectInitialGold(initialGoldId === g.id ? null : g.id)}
                  />
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.hint}>Agregá un Oro sin habilidad al mazo para elegirlo como Oro Inicial.</Text>
            )}
          </View>

          {validation ? (
            validation.legal ? (
              <View style={[styles.banner, styles.bannerOk]}>
                <Text style={styles.bannerOkTxt}>
                  ✓ Mazo legal en {activeFormat.name} · {validation.stats.allies} Aliados
                </Text>
              </View>
            ) : (
              <View style={[styles.banner, styles.bannerBad]}>
                <Text style={styles.bannerBadTitle}>
                  {errors.length === 1 ? '1 pendiente para ser legal' : `${errors.length} pendientes para ser legal`}
                  {' · '}
                  {validation.stats.allies}/{activeFormat.minAllies} Aliados
                </Text>
                {shownErrors.map((e, idx) => (
                  <Text key={`${e.code}-${e.printingId ?? e.cardKey ?? idx}`} style={styles.errorTxt}>
                    • {e.message}
                  </Text>
                ))}
                {hiddenCount > 0 ? (
                  <Pressable onPress={() => setExpanded(true)} hitSlop={6}>
                    <Text style={styles.moreTxt}>Ver {hiddenCount} más</Text>
                  </Pressable>
                ) : expanded && errors.length > MAX_COLLAPSED_ERRORS ? (
                  <Pressable onPress={() => setExpanded(false)} hitSlop={6}>
                    <Text style={styles.moreTxt}>Mostrar menos</Text>
                  </Pressable>
                ) : null}
              </View>
            )
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function Chip({
  label,
  active,
  disabled,
  onPress,
}: {
  label: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.chip, active && styles.chipActive, disabled && { opacity: 0.5 }]}
    >
      <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  row: { gap: 4 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  chips: { gap: 6, paddingVertical: 1 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: {
    borderColor: colors.accent,
    backgroundColor: '#362717',
  },
  chipTxt: { color: colors.text, fontSize: 12 },
  chipTxtActive: { color: colors.accent, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 12 },
  banner: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
  bannerOk: {
    borderColor: colors.ok,
    backgroundColor: '#192a19',
  },
  bannerOkTxt: { color: colors.ok, fontSize: 13, fontWeight: '700' },
  bannerBad: {
    borderColor: colors.danger,
    backgroundColor: '#2c1717',
  },
  bannerBadTitle: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  errorTxt: { color: colors.text, fontSize: 12 },
  moreTxt: { color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: 2 },
});
