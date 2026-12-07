// The Widgets screen: live previews of every home-screen widget over a sample
// wallpaper, all the look settings (theme, background, transparency, accent,
// text size, finished tasks), one-tap "add to home screen", the sync state of
// ticks made from widgets, and app updates.
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { requestPinWidget, WidgetPreview } from 'react-native-android-widget';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ColorPicker } from '../../components/ColorPicker';
import { Button, Card, Chip, T } from '../../components/ui';
import { clearWidgetLog, loadWidgetLog } from '../../lib/outbox';
import { useStore } from '../../lib/store';
import { type as size, usePalette } from '../../lib/theme';
import { currentVersion, downloadPageUrl, useUpdateCheck } from '../../lib/updates';
import { WIDGET_INFO, WIDGETS, type WidgetName } from '../../widgets/components';
import { loadMonth } from '../../widgets/data';
import type { RangeReport } from '../../lib/types';
import { makeLook } from '../../widgets/look';
import {
  ACCENTS, DEFAULT_PREFS, loadWidgetPrefs, saveWidgetPrefs, SOLID_PRESETS,
  type AccentName, type TextSize, type WidgetBackground, type WidgetPrefs, type WidgetTheme,
} from '../../widgets/prefs';
import { refreshWidgets } from '../../widgets/refresh';

const ORDER: WidgetName[] = ['Today', 'Next', 'Progress', 'Together', 'Board', 'Duel', 'Partner', 'Week', 'Month'];
const WALLPAPERS: [string, string, string][] = [
  ['#5B7CFA', '#9B6BFF', '#F58BB4'],
  ['#0F2027', '#203A43', '#2C5364'],
  ['#F6D365', '#FDA085', '#F76B8A'],
  ['#E9EEF5', '#DDE6F2', '#F5F7FA'],
];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T size={size.sm} muted bold>{label}</T>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

// A tap-to-set bar for transparency, 0-100 in steps of 10.
function OpacityBar({ value, onChange, color }: { value: number; onChange: (v: number) => void; color: string }) {
  const p = usePalette();
  const steps = Array.from({ length: 11 }, (_, i) => i * 10);
  return (
    <View style={{ gap: 6, width: '100%' }}>
      <View style={styles.opacityRow}>
        {steps.map((s) => (
          <Pressable
            key={s}
            onPress={() => onChange(s)}
            hitSlop={6}
            style={[styles.opacityStep, { backgroundColor: s <= value ? color : p.track, opacity: s <= value ? 0.35 + (s / 100) * 0.65 : 1 }]}
          />
        ))}
      </View>
      <View style={styles.between}>
        <T size={size.xs} muted>See-through</T>
        <T size={size.xs} bold>{value}%</T>
        <T size={size.xs} muted>Solid</T>
      </View>
    </View>
  );
}

const isPreset = (c: string | null) => !!c && SOLID_PRESETS.some((s) => s.color.toLowerCase() === c.toLowerCase());

// Card colors for the Solid background: automatic (white or black with the
// theme), ready-made colors, or any color from the picker.
function SolidColors({ value, custom, onCustom, onChange, onDragging }: {
  value: string | null;
  custom: boolean;
  onCustom: () => void;
  onChange: (color: string | null) => void;
  onDragging: (dragging: boolean) => void;
}) {
  const p = usePalette();
  const own = !!value && !isPreset(value);
  // A thin outline so deep colors still show on a dark page and pale ones on a light page.
  const edge = `${p.text}33`;
  const ring = (active: boolean) => [styles.swatch, { borderColor: active ? p.text : 'transparent' }];
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.between}>
        <T size={size.sm} muted bold>Card color</T>
        <T size={size.xs} muted>{value ? value.toUpperCase() : 'Auto · follows the theme'}</T>
      </View>
      <View style={styles.wrap}>
        <Pressable accessibilityLabel="Automatic" onPress={() => onChange(null)} style={ring(!value)}>
          <View style={[styles.swatchInner, styles.autoSwatch, { borderColor: edge }]}>
            <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />
            <View style={{ flex: 1, backgroundColor: '#141416' }} />
          </View>
        </Pressable>
        {SOLID_PRESETS.map((c) => (
          <Pressable key={c.color} accessibilityLabel={c.label} onPress={() => onChange(c.color)} style={ring(value?.toLowerCase() === c.color.toLowerCase())}>
            <View style={[styles.swatchInner, { backgroundColor: c.color, borderWidth: 1, borderColor: edge }]} />
          </Pressable>
        ))}
        <Pressable accessibilityLabel="Pick any color" onPress={onCustom} style={ring(own || custom)}>
          <LinearGradient
            colors={['#FF5E5E', '#FFD15E', '#5EE08A', '#5EC8FF', '#A57BFF', '#FF6FCF']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={[styles.swatchInner, { overflow: 'hidden' }]}
          >
            {own ? <View style={[styles.ownDot, { backgroundColor: value!, borderColor: '#fff' }]} /> : <T size={16} bold color="#fff">+</T>}
          </LinearGradient>
        </Pressable>
      </View>
      {custom ? (
        <ColorPicker
          value={value ?? '#3B6FE0'}
          onChange={(hex) => onChange(hex)}
          onDragging={onDragging}
        />
      ) : null}
      <T size={size.xs} muted>Text and checkmarks turn light or dark to stay readable on the color.</T>
    </View>
  );
}

export default function WidgetsScreen() {
  const p = usePalette();
  const { width } = useWindowDimensions();
  const { board, session, syncing, refresh, refreshing } = useStore();
  const [prefs, setPrefs] = useState<WidgetPrefs>(DEFAULT_PREFS);
  const [selected, setSelected] = useState<WidgetName>('Today');
  const [wallpaper, setWallpaper] = useState(0);
  const [previewDark, setPreviewDark] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [pinNote, setPinNote] = useState('');
  const [month, setMonth] = useState<RangeReport | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const update = useUpdateCheck();

  useEffect(() => {
    loadWidgetPrefs().then(setPrefs);
    loadWidgetLog().then(setLog);
  }, []);

  const today = board?.today;
  useEffect(() => {
    if (session && today) loadMonth(session, today).then(setMonth);
  }, [session, today]);

  // The preview updates at once; the home-screen widgets are redrawn once the
  // taps settle (stepping through transparency is several taps), straight from
  // the new settings and without waiting for the server.
  const redrawTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const change = useCallback((patch: Partial<WidgetPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveWidgetPrefs(next).catch(() => {});
    if (redrawTimer.current) clearTimeout(redrawTimer.current);
    redrawTimer.current = setTimeout(() => {
      redrawTimer.current = null;
      refreshWidgets(session, board, { prefs: next, styleOnly: true }).catch(() => {});
    }, 150);
  }, [prefs, session, board]);

  const info = WIDGET_INFO[selected];
  const previewW = Math.min(width - 56, info.width);
  const previewH = Math.round(info.height * (previewW / info.width));
  const meIndex = Math.max(0, board?.members.findIndex((m) => m.userId === session?.user.telegramId) ?? 0);
  const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && previewDark);
  const look = makeLook(prefs, dark, meIndex);
  const Component = WIDGETS[selected];
  const data = { board, meId: session?.user.telegramId ?? null, month, syncing };
  const ownColor = meIndex === 0 ? p.zen : p.lily;

  const pin = async () => {
    const ok = await requestPinWidget({ widgetName: selected }).catch(() => false);
    setPinNote(ok
      ? 'Check your home screen to place it.'
      : 'Your launcher does not support this — long-press the home screen → Widgets → Lizen.');
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: 'transparent' }}>
      <ScrollView contentContainerStyle={styles.page} scrollEnabled={!dragging}>
        <View>
          <T size={size.xl} bold>Widgets</T>
          <T size={size.sm} muted>Tick tasks right from your home screen</T>
        </View>

        {update.available && update.release ? (
          <Pressable onPress={() => Linking.openURL(downloadPageUrl())}>
            <Card style={[styles.updateCard, { borderColor: p.good }]}>
              <T bold>⬆️ Update available — v{update.release.version}</T>
              <T size={size.sm} muted>You have v{currentVersion()}. Tap to download; it installs over this one.</T>
            </Card>
          </Pressable>
        ) : null}

        {/* Gallery */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ORDER.map((name) => (
            <Chip key={name} label={WIDGET_INFO[name].label} active={selected === name} onPress={() => setSelected(name)} color={ownColor} />
          ))}
        </ScrollView>

        <LinearGradient colors={WALLPAPERS[wallpaper]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.wallpaper}>
          {Platform.OS === 'android' && board ? (
            <WidgetPreview
              key={`${selected}-${JSON.stringify(prefs)}-${dark}`}
              width={previewW}
              height={previewH}
              renderWidget={(s) => <Component data={data} size={s} look={look} prefs={prefs} />}
            />
          ) : (
            <T muted>{board ? 'Previews show on Android' : 'Loading…'}</T>
          )}
          <View style={styles.wallpaperPicker}>
            {WALLPAPERS.map((w, i) => (
              <Pressable key={i} onPress={() => setWallpaper(i)} style={[styles.wallDot, { borderColor: i === wallpaper ? '#fff' : 'transparent' }]}>
                <LinearGradient colors={w} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
              </Pressable>
            ))}
            {prefs.theme === 'system' ? (
              <Pressable onPress={() => setPreviewDark((d) => !d)} style={styles.modePill}>
                <T size={size.xs} bold color="#fff">{previewDark ? '🌙 Dark' : '☀️ Light'}</T>
              </Pressable>
            ) : null}
          </View>
        </LinearGradient>

        <View style={{ gap: 4 }}>
          <T bold>{info.label}</T>
          <T size={size.sm} muted>{info.description}</T>
        </View>
        <Button label="＋ Add to home screen" onPress={pin} />
        {pinNote ? <T size={size.sm} muted>{pinNote}</T> : null}

        {/* Look */}
        <Card style={{ gap: 16 }}>
          <T bold size={size.lg}>Look</T>
          <Row label="Theme">
            {(['system', 'light', 'dark'] as WidgetTheme[]).map((t) => (
              <Chip key={t} label={t === 'system' ? 'Match phone' : t === 'light' ? 'Light' : 'Dark'} active={prefs.theme === t} onPress={() => change({ theme: t })} />
            ))}
          </Row>
          <Row label="Background">
            {(['glass', 'solid', 'color'] as WidgetBackground[]).map((b) => (
              <Chip key={b} label={b === 'glass' ? 'Glass' : b === 'solid' ? 'Solid' : 'Colorful'} active={prefs.background === b} onPress={() => change({ background: b })} />
            ))}
          </Row>
          {prefs.background === 'solid' ? (
            <SolidColors
              value={prefs.solidColor}
              custom={customOpen}
              onCustom={() => setCustomOpen((o) => !o)}
              onChange={(solidColor) => change({ solidColor })}
              onDragging={setDragging}
            />
          ) : null}
          <Row label="Transparency">
            <OpacityBar value={prefs.opacity} onChange={(opacity) => change({ opacity })} color={p.text} />
          </Row>
          <Row label="Accent color">
            {(['member', ...Object.keys(ACCENTS)] as AccentName[]).map((a) => {
              const color = a === 'member' ? ownColor : ACCENTS[a as Exclude<AccentName, 'member'>][dark ? 'dark' : 'light'];
              const active = prefs.accent === a;
              return (
                <Pressable key={a} onPress={() => change({ accent: a })} style={[styles.swatch, { borderColor: active ? p.text : 'transparent' }]}>
                  <View style={[styles.swatchInner, { backgroundColor: color }]}>
                    {a === 'member' ? <T size={10} bold color="#fff">ME</T> : null}
                  </View>
                </Pressable>
              );
            })}
          </Row>
          <Row label="Text size">
            {(['small', 'medium', 'large'] as TextSize[]).map((t) => (
              <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} active={prefs.textSize === t} onPress={() => change({ textSize: t })} />
            ))}
          </Row>
          <Row label="Finished tasks">
            <Chip label="Keep in the list" active={prefs.showCompleted} onPress={() => change({ showCompleted: true })} />
            <Chip label="Hide when done" active={!prefs.showCompleted} onPress={() => change({ showCompleted: false })} />
          </Row>
          <Button label="Reset to default" kind="ghost" onPress={() => change(DEFAULT_PREFS)} />
        </Card>

        {/* Sync */}
        <Card style={{ gap: 8 }}>
          <T bold size={size.lg}>Ticks from widgets</T>
          <T size={size.sm} muted>
            {syncing
              ? `${syncing} tick${syncing === 1 ? '' : 's'} saved on this phone, waiting for the server. They're already counted on your widgets.`
              : 'Everything you ticked has reached the server. ✓'}
          </T>
          <Button label={refreshing ? 'Sending…' : 'Send now & refresh widgets'} kind="ghost" onPress={async () => { await refresh(); setLog(await loadWidgetLog()); }} />
          {log.length ? (
            <View style={{ gap: 4, marginTop: 4 }}>
              <T size={size.xs} muted bold>Recent problems</T>
              {log.slice(0, 6).map((line, i) => <T key={i} size={size.xs} muted>{line}</T>)}
              <Pressable onPress={async () => { await clearWidgetLog(); setLog([]); }}>
                <T size={size.xs} color={p.zen}>Clear</T>
              </Pressable>
            </View>
          ) : null}
        </Card>

        {/* Battery: Samsung puts background apps to sleep, which delays widgets */}
        <Card style={{ gap: 8 }}>
          <T bold size={size.lg}>Keep widgets quick</T>
          <T size={size.sm} muted>
            Phones put apps they think you don&apos;t use to sleep, and then widgets update late or stay on
            &quot;Loading&quot; after a restart. In Lizen&apos;s settings, open Battery and choose Unrestricted.
            On Samsung, also make sure Lizen isn&apos;t in Sleeping or Deep sleeping apps.
          </T>
          <Button label="Open Lizen's settings" kind="ghost" onPress={() => Linking.openSettings()} />
        </Card>

        {/* App */}
        <Card style={{ gap: 8 }}>
          <T bold size={size.lg}>App</T>
          <T size={size.sm} muted>Lizen v{currentVersion()}{update.release && !update.available ? ' · up to date' : ''}</T>
          {update.available && update.release ? (
            <Button label={`Update to v${update.release.version}`} onPress={() => Linking.openURL(downloadPageUrl())} />
          ) : (
            <Button label={update.checking ? 'Checking…' : 'Check for updates'} kind="ghost" onPress={() => update.check(true)} />
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 40 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  wallpaper: { borderRadius: 24, padding: 14, alignItems: 'center', gap: 12, overflow: 'hidden' },
  wallpaperPicker: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  wallDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, overflow: 'hidden' },
  modePill: { backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  opacityRow: { flexDirection: 'row', gap: 4, height: 22, alignItems: 'center' },
  opacityStep: { flex: 1, height: 22, borderRadius: 6 },
  swatch: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, padding: 3 },
  swatchInner: { flex: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  updateCard: { gap: 4, borderWidth: 1.5 },
  autoSwatch: { flexDirection: 'row', alignItems: 'stretch', overflow: 'hidden', borderWidth: 1 },
  ownDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 2 },
});
