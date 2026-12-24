import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CelebrateProvider } from '../components/celebrate';
import { GlassProvider } from '../components/glass';
import { StoreProvider } from '../lib/store';
import { dark, ThemeProvider, usePalette, useThemeMode } from '../lib/theme';

function Screens() {
  const p = usePalette();
  const { mode } = useThemeMode();
  const base = p === dark ? DarkTheme : DefaultTheme;
  // The navigator must not paint its own page over the backdrop.
  const navigation = { ...base, colors: { ...base.colors, background: 'transparent' } };
  return (
    <NavigationTheme value={navigation}>
    <StatusBar style={mode === 'system' ? 'auto' : mode === 'dark' ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="login" />
      {/* Screens are see-through (the backdrop is behind them all), so the old
          one slides fully away instead of showing through the new one. */}
      <Stack.Screen name="widgets" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="habit/[key]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen
        name="task/[id]"
        options={{ presentation: 'modal', headerShown: true, headerStyle: { backgroundColor: p.glassStrong }, headerTintColor: p.text, headerShadowVisible: false }}
      />
    </Stack>
    </NavigationTheme>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <GlassProvider>
          <StoreProvider>
            <CelebrateProvider>
              <Screens />
            </CelebrateProvider>
          </StoreProvider>
        </GlassProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
