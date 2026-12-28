import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { WhatsNewOnUpdate } from '../components/WhatsNew';
import { PendingProvider } from '../lib/pending';
import { SessionProvider } from '../lib/session';
import { colors } from '../lib/theme';

export default function RootLayout() {
  return (
    <SessionProvider>
      <PendingProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            contentStyle: { backgroundColor: colors.bg },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ title: 'Ingresar' }} />
        </Stack>
        <WhatsNewOnUpdate />
      </PendingProvider>
    </SessionProvider>
  );
}
