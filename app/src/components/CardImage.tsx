import { Image, type ImageStyle } from 'expo-image';
import { useState } from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Printing } from '../lib/matcher';
import { colors } from '../lib/theme';

/** Usa la copia WebP del espejo y, si todavía no está, la imagen original. */
export function CardImage({ printing, style, contentFit }: { printing: Printing; style: StyleProp<ImageStyle>; contentFit: 'cover' | 'contain' }) {
  const [fallback, setFallback] = useState(false);
  // Las cartas que solo están en myl.cl no tienen imagen que se pueda usar.
  if (!printing.thumb && !printing.image) {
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
      source={fallback ? printing.image : printing.thumb}
      onError={() => setFallback(true)}
      style={style}
      contentFit={contentFit}
      transition={150}
    />
  );
}
