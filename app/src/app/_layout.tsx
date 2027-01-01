import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { WhatsNewOnUpdate } from '../components/WhatsNew';
import { refreshCatalog } from '../lib/catalog';
import { PendingProvider } from '../lib/pending';
import { SessionProvider } from '../lib/session';
import { colors } from '../lib/theme';

export default function RootLayout() {
  useEffect(() => {
    // Después del primer dibujo: armar el índice del catálogo tarda ~1 s.
    const timer = setTimeout(refreshCatalog, 50);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshCatalog();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <PendingProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.text,
              contentStyle: { backgroundColor: colors.bg },
            }}>
            <Stack.Screen name="(drawer)" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ title: 'Ingresar' }} />
          </Stack>
          <WhatsNewOnUpdate />
        </PendingProvider>
      </SessionProvider>
    </GestureHandlerRootView>
  );
}
