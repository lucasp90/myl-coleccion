import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Redirect, Tabs } from 'expo-router';
import { DrawerToggleButton } from 'expo-router/drawer';

import { usePending } from '../../../lib/pending';
import { useSession } from '../../../lib/session';
import { colors } from '../../../lib/theme';

export default function TabLayout() {
  const { session, loading } = useSession();
  const { items } = usePending();
  if (loading) return null;
  if (!session) return <Redirect href="/login" />;
  const pending = items.reduce((n, i) => n + i.quantity, 0);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.bg },
        headerLeft: () => <DrawerToggleButton tintColor={colors.text} />,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
          tabBarIcon: ({ color, size }) => (
            <MaterialCommunityIcons name="book-open-page-variant" color={color as string} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Cargar',
          headerShown: false,
          tabBarBadge: pending || undefined,
          tabBarIcon: ({ color, size }) => <Ionicons name="scan" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Buscar',
          tabBarIcon: ({ color, size }) => <Ionicons name="search" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="wishlist"
        options={{
          href: null,
          title: 'Deseados',
          tabBarIcon: ({ color, size }) => <Ionicons name="heart" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="collection"
        options={{
          href: null,
          title: 'Mi colección',
          tabBarIcon: ({ color, size }) => <Ionicons name="albums" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="deals"
        options={{
          href: null,
          title: 'Tratos',
          tabBarIcon: ({ color, size }) => <Ionicons name="swap-horizontal" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="decks"
        options={{
          href: null,
          title: 'Mazos',
          tabBarIcon: ({ color, size }) => <Ionicons name="layers" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen name="cards" options={{ href: null, title: 'Mis cartas' }} />
      <Tabs.Screen name="deck" options={{ href: null, title: 'Mazo' }} />
    </Tabs>
  );
}
