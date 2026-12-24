import { Redirect, Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassFill } from '../../components/glass';
import { Icon, type IconName } from '../../components/ui';
import { useStore } from '../../lib/store';
import { usePalette } from '../../lib/theme';

// Filled when it is the open tab, outlined otherwise.
const icon = (name: string) =>
  function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon name={(focused ? name : `${name}-outline`) as IconName} color={color as string} size={25} />;
  };

export default function TabLayout() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { ready, session } = useStore();
  if (!ready) return null;
  if (!session) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.text,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: {
          backgroundColor: 'transparent', borderTopColor: p.glassBorder, borderTopWidth: 1, elevation: 0,
          height: 62 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom,
        },
        tabBarBackground: () => <GlassFill />,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarAllowFontScaling: false,
        sceneStyle: { backgroundColor: 'transparent' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('checkmark-circle') }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: icon('calendar') }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks', tabBarIcon: icon('flame') }} />
      <Tabs.Screen name="week" options={{ title: 'Week', tabBarIcon: icon('trophy') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
