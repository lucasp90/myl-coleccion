import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname, type Href } from 'expo-router';
import { DrawerContentScrollView, type DrawerContentComponentProps } from 'expo-router/drawer';
import { useState, type ComponentProps } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { signOut as dataSignOut } from '../lib/data';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';
import { appVersion, releases, WhatsNew } from './WhatsNew';

const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL;

type Icon = ComponentProps<typeof Ionicons>['name'];

const SCREENS: { href: Href & string; label: string; icon: Icon; also?: string[] }[] = [
  { href: '/collection', label: 'Mi colección', icon: 'albums', also: ['/cards'] },
  { href: '/wishlist', label: 'Deseados', icon: 'heart' },
  { href: '/deals', label: 'Tratos', icon: 'swap-horizontal' },
  { href: '/decks', label: 'Mazos', icon: 'layers', also: ['/deck'] },
];

export function AppDrawer({ navigation }: DrawerContentComponentProps) {
  const pathname = usePathname();
  const { session } = useSession();
  const [showChangelog, setShowChangelog] = useState(false);

  const go = (href: Href) => {
    navigation.closeDrawer();
    router.navigate(href);
  };

  const signOut = () =>
    Alert.alert('Cerrar sesión', '¿Querés salir de tu cuenta?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => dataSignOut() },
    ]);

  return (
    <DrawerContentScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>MyL Colección</Text>
      {session?.user.email ? <Text style={styles.muted}>{session.user.email}</Text> : null}

      <View style={styles.group}>
        {SCREENS.map((s) => (
          <Item key={s.href} icon={s.icon} label={s.label} active={pathname === s.href || !!s.also?.includes(pathname)} onPress={() => go(s.href)} />
        ))}
      </View>

      <View style={styles.group}>
        <Item
          icon="sparkles"
          label="Novedades"
          onPress={() => {
            navigation.closeDrawer();
            setShowChangelog(true);
          }}
        />
        {WEB_URL ? <Item icon="globe-outline" label="Carpeta web" onPress={() => Linking.openURL(WEB_URL)} /> : null}
        <Item icon="log-out-outline" label="Cerrar sesión" onPress={signOut} />
      </View>

      {appVersion ? <Text style={[styles.muted, styles.version]}>v{appVersion}</Text> : null}
      {showChangelog ? <WhatsNew releases={releases} title="Novedades" onClose={() => setShowChangelog(false)} /> : null}
    </DrawerContentScrollView>
  );
}

function Item({ icon, label, active, onPress }: { icon: Icon; label: string; active?: boolean; onPress: () => void }) {
  const color = active ? colors.accent : colors.text;
  return (
    <Pressable style={[styles.item, active && styles.itemActive]} onPress={onPress}>
      <Ionicons name={icon} size={22} color={color} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 16 },
  title: { color: colors.accent, fontSize: 20, fontWeight: '800' },
  muted: { color: colors.muted },
  group: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10 },
  itemActive: { backgroundColor: colors.card },
  label: { fontSize: 16, fontWeight: '600' },
  version: { textAlign: 'center' },
});
