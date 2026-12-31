import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';
import { CardImage } from './CardImage';

type Props = {
  printing: Printing | null;
  /** Nombre del mazo: su inicial va en el dorso cuando no hay portada. */
  name: string;
  style?: StyleProp<ViewStyle>;
  onSettled?: () => void;
};

/** Portada del mazo con proporción de carta; sin portada, un dorso del mismo tamaño con la inicial. */
export function DeckCover({ printing, name, style, onSettled }: Props) {
  return (
    <View style={[styles.frame, style]}>
      {printing ? (
        <CardImage key={printing.id} printing={printing} style={StyleSheet.absoluteFill} contentFit="cover" onSettled={onSettled} />
      ) : (
        <View style={styles.back}>
          <Text style={styles.initial} adjustsFontSizeToFit numberOfLines={1}>
            {name.trim().charAt(0).toUpperCase() || '?'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { aspectRatio: 512 / 735, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.border },
  back: {
    flex: 1,
    margin: 4,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { color: colors.accent, fontSize: 40, fontWeight: '800', opacity: 0.8 },
});
