import { Image, type ImageStyle } from 'expo-image';
import { useState } from 'react';
import type { StyleProp } from 'react-native';

import type { Printing } from '../lib/matcher';

/** Usa la copia WebP del espejo y, si todavía no está, la imagen original. */
export function CardImage({ printing, style, contentFit }: { printing: Printing; style: StyleProp<ImageStyle>; contentFit: 'cover' | 'contain' }) {
  const [fallback, setFallback] = useState(false);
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
