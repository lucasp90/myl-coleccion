import { Image, type ImageStyle } from 'expo-image';
import { useState } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { rawMirrorUrl, type Printing } from '../lib/matcher';
import { colors } from '../lib/theme';

/** Usa la copia WebP del espejo (jsDelivr y, si falla, GitHub) y, si todavía no está, la imagen original. */
export function CardImage({ printing, style, contentFit }: { printing: Printing; style: StyleProp<ImageStyle>; contentFit: 'cover' | 'contain' }) {
  const sources = [printing.thumb, rawMirrorUrl(printing.thumb), printing.image].filter(Boolean);
  const [step, setStep] = useState(0);
  const source = sources[step] ?? '';
  // Sin espejo ni imagen usable (las que solo están en myl.cl): queda el nombre.
  if (!source) {
    return (
      <View style={[style as StyleProp<ViewStyle>, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.border, padding: 2 }]}>
        <Text style={{ color: colors.muted, fontSize: 9, textAlign: 'center' }} numberOfLines={4}>
          {printing.name}
        </Text>
      </View>
    );
  }
  return (
    <Image
      source={source}
      onError={() => setStep(step + 1)}
      style={style}
      contentFit={contentFit}
      transition={150}
    />
  );
}
