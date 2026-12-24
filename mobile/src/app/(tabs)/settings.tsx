// Settings: widgets, how the app looks, reminders, updates and the account.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { usePull } from '../../components/pull';
import { Avatar, Button, Card, Chip, Icon, ScreenHeader, T } from '../../components/ui';
import { loadNotifyPrefs, saveNotifyPrefs, type NotifyPrefs } from '../../lib/notify';
import { useStore } from '../../lib/store';
import { BLUR_SUPPORTED, memberColor, type as size, usePalette, useThemeMode, type SurfaceStyle, type ThemeMode } from '../../lib/theme';
import { currentVersion, downloadPageUrl, useUpdateCheck } from '../../lib/updates';

export default function SettingsScreen() {
  const p = usePalette();
  const { session, board, logout, refresh } = useStore();
  const pull = usePull();
  const { mode, setMode, surface, setSurface } = useThemeMode();
  const [notify, setNotify] = useState<NotifyPrefs | null>(null);
  const update = useUpdateCheck();
  const meIndex = Math.max(0, board?.members.findIndex((m) => m.userId === session?.user.telegramId) ?? 0);

  useEffect(() => { loadNotifyPrefs().then(setNotify); }, []);

  const toggleNotify = async (key: keyof NotifyPrefs) => {
    if (!notify) return;
    const next = { ...notify, [key]: !notify[key] };
    setNotify(next);
    await saveNotifyPrefs(next);
    refresh(); // re-plans the phone's reminders with the new settings
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: 'transparent' }}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false} refreshControl={pull}>
        <ScreenHeader title="Settings" />

        <Pressable accessibilityRole="button" onPress={() => router.push('/widgets')} style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}>
          <Card style={styles.link}>
            <Icon name="apps-outline" size={24} color={p.text} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold>Home-screen widgets</T>
              <T size={size.sm} muted>Add one, or change how they look</T>
            </View>
            <Icon name="chevron-forward" size={20} />
          </Card>
        </Pressable>

        <Card style={{ gap: 10 }}>
          <T bold>Appearance</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {([['system', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']] as [ThemeMode, string][]).map(([m, label]) => (
              <Chip
                key={m}
                label={label}
                active={mode === m}
                onPress={() => {
                  setMode(m);
                  refresh(); // redraws the home-screen widgets in the new theme
                }}
              />
            ))}
          </View>
          <T size={size.sm} bold style={{ marginTop: 4 }}>Style</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {([['solid', 'Solid'], ['glass', 'Glass'], ['blur', 'Frosted blur']] as [SurfaceStyle, string][])
              .filter(([v]) => v !== 'blur' || BLUR_SUPPORTED).map(([v, label]) => (
              <Chip
                key={v}
                label={label}
                active={surface === v}
                onPress={() => {
                  setSurface(v);
                  refresh();
                }}
              />
            ))}
          </View>
          <T size={size.xs} muted>{BLUR_SUPPORTED
            ? 'The app and your home-screen widgets both follow these. Widgets can’t blur, so Glass and Frosted blur both look like clear glass there.'
            : 'The app and your home-screen widgets both follow these. Frosted blur needs Android 12 or newer. Solid is the lightest on the phone.'}</T>
        </Card>

        {notify ? (
          <Card style={{ gap: 10 }}>
            <T bold>Notifications</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              <Chip label="Task reminders" active={notify.reminders} onPress={() => toggleNotify('reminders')} />
              <Chip label="Evening nudge" active={notify.nudge} onPress={() => toggleNotify('nudge')} />
              <Chip label={`${board?.members.find((m) => m.userId !== session?.user.telegramId)?.name ?? 'Partner'}’s ticks`} active={notify.partner} onPress={() => toggleNotify('partner')} />
            </View>
            <T size={size.xs} muted>Reminders arrive at each task’s time (skipped once it’s ticked). The nudge comes at 21:30 and 05:00 while tasks are still open. Partner ticks show up when the app or widgets sync.</T>
          </Card>
        ) : null}

        <Card style={{ gap: 10 }}>
          <T bold>App</T>
          <T size={size.sm} muted>Lizen {currentVersion()}{update.release && !update.available ? ', up to date' : ''}</T>
          {update.available && update.release ? (
            <Button label={`Update to ${update.release.version}`} onPress={() => Linking.openURL(downloadPageUrl())} />
          ) : (
            <Button label={update.checking ? 'Checking…' : 'Check for updates'} kind="ghost" onPress={() => update.check(true)} />
          )}
        </Card>

        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar name={session?.user.name ?? '?'} color={memberColor(p, meIndex)} diameter={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold>{session?.user.name}</T>
              <T size={12} muted lines={1}>{session?.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
          </View>
          <Button
            label="Log out"
            kind="ghost"
            onPress={() => Alert.alert('Log out?', 'Your widgets will stop updating until you log in again.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Log out', style: 'destructive', onPress: logout },
            ])}
          />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 14, gap: 12, paddingBottom: 28 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
