import { Drawer } from 'expo-router/drawer';

import { AppDrawer } from '../../components/AppDrawer';
import { colors } from '../../lib/theme';

export default function DrawerLayout() {
  return (
    <Drawer
      drawerContent={(props) => <AppDrawer {...props} />}
      screenOptions={{ headerShown: false, drawerStyle: { backgroundColor: colors.bg } }}>
      <Drawer.Screen name="(tabs)" />
    </Drawer>
  );
}
