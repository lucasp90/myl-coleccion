import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/** Captura la vista como PNG y abre el selector para compartirla. */
export async function shareViewAsImage(ref: RefObject<ComponentRef<typeof View> | null>, title: string) {
  if (!ref.current) return;
  const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
  await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: title });
}
