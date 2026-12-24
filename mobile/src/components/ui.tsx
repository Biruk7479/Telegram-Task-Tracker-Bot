// Small building blocks shared by the screens, with the motion that makes the
// app feel alive: bars that fill smoothly, presses that give, cards that
// settle into place (celebrate.tsx has the confetti).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Easing, Pressable, StyleSheet, Text, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type as size, usePalette } from '../lib/theme';
import { GlassFill } from './glass';

export type IconName = keyof typeof Ionicons.glyphMap;

// A frosted-glass panel: the backdrop blurred behind a translucent fill and a
// bright edge. `plain` skips the live blur, for long lists of cards.
export function Card({ children, style, plain }: { children: ReactNode; style?: StyleProp<ViewStyle>; plain?: boolean }) {
  const p = usePalette();
  return (
    <View style={[styles.card, { borderColor: p.glassBorder }, style]}>
      <GlassFill plain={plain} />
      {children}
    </View>
  );
}

export function T({ children, size: fontSize = size.md, color, bold, muted, style, lines }: {
  children: ReactNode; size?: number; color?: string; bold?: boolean; muted?: boolean; style?: StyleProp<TextStyle>; lines?: number;
}) {
  const p = usePalette();
  return (
    <Text
      numberOfLines={lines}
      // Follows the phone's text size, but not so far that rows break apart.
      maxFontSizeMultiplier={1.2}
      style={[{ fontSize, color: color ?? (muted ? p.muted : p.text), fontWeight: bold ? '700' : '400' }, style]}
    >
      {children}
    </Text>
  );
}

// A progress bar that eases to its new value instead of jumping.
export function Bar({ fraction, color, height = 12 }: { fraction: number; color: string; height?: number }) {
  const p = usePalette();
  const clamped = Math.max(0, Math.min(1, fraction));
  const value = useState(() => new Animated.Value(clamped))[0];
  useEffect(() => {
    Animated.spring(value, { toValue: clamped, useNativeDriver: false, friction: 9, tension: 50 }).start();
  }, [clamped, value]);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: p.track, overflow: 'hidden', flex: 1 }}>
      <Animated.View
        style={{
          height,
          borderRadius: height / 2,
          backgroundColor: color,
          width: value.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      />
    </View>
  );
}

// Fades and slides its children in once, optionally after a delay (for staggering).
export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 380, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [delay, v]);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

// A Pressable that dips slightly while held, so every touch is felt.
// `containerStyle` sizes the touch area itself, e.g. { flex: 1 } to fill a row.
export function PressableScale({ children, onPress, onLongPress, disabled, style, containerStyle }: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; disabled?: boolean;
  style?: StyleProp<ViewStyle>; containerStyle?: StyleProp<ViewStyle>;
}) {
  const scale = useState(() => new Animated.Value(1))[0];
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={300}
      disabled={disabled}
      onPressIn={() => to(0.96)}
      onPressOut={() => to(1)}
      style={containerStyle}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function Button({ label, onPress, kind = 'primary', disabled, style }: {
  label: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  const bg = kind === 'primary' ? p.accent : p.glass;
  const fg = kind === 'primary' ? p.card : kind === 'danger' ? p.danger : p.text;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, { backgroundColor: bg, borderColor: kind === 'primary' ? bg : p.glassBorder, opacity: disabled ? 0.4 : 1 }, style]}
    >
      <Text maxFontSizeMultiplier={1.2} style={{ color: fg, fontWeight: '700', fontSize: size.md }}>{label}</Text>
    </PressableScale>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) {
  const p = usePalette();
  const tint = color ?? p.accent;
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.chip, { borderColor: active ? tint : p.glassBorder, backgroundColor: active ? tint : p.glass }]}
    >
      <Text maxFontSizeMultiplier={1.2} style={{ color: active ? p.card : p.text, fontSize: size.sm, fontWeight: active ? '700' : '500' }}>{label}</Text>
    </PressableScale>
  );
}

export function Icon({ name, size: s = 20, color }: { name: IconName; size?: number; color?: string }) {
  const p = usePalette();
  return <Ionicons name={name} size={s} color={color ?? p.muted} />;
}

export function IconButton({ name, label, onPress, color, filled }: {
  name: IconName; label: string; onPress: () => void; color?: string; filled?: boolean;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, {
        backgroundColor: filled ? p.accent : p.glass, borderColor: filled ? p.accent : p.glassBorder, opacity: pressed ? 0.6 : 1,
      }]}
    >
      <Ionicons name={name} size={20} color={color ?? (filled ? p.card : p.text)} />
    </Pressable>
  );
}

// The top of every screen: a small line, a big title, and buttons on the right.
export function ScreenHeader({ over, title, lines = 1, left, children }: {
  over?: string; title: string; lines?: number; left?: ReactNode; children?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      {left}
      <View style={{ flex: 1 }}>
        {over ? <T size={size.sm} muted lines={1}>{over}</T> : null}
        <T size={lines > 1 && title.length > 22 ? size.lg : size.xl} bold lines={lines} style={{ letterSpacing: -0.5 }}>{title}</T>
      </View>
      {children}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.section}>
      <T size={size.md} bold style={{ flex: 1 }} lines={1}>{children}</T>
      {typeof right === 'string' ? <T size={size.sm} muted>{right}</T> : right}
    </View>
  );
}

// Two or three choices side by side, one of them on.
export function Segmented<V extends string>({ options, value, onChange }: {
  options: { value: V; label: string; color?: string }[]; value: V; onChange: (v: V) => void;
}) {
  const p = usePalette();
  return (
    <View style={[styles.segmented, { backgroundColor: p.track }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, on ? { backgroundColor: o.color ?? p.accent } : null]}
          >
            <T size={size.sm} bold={on} lines={1} color={on ? (o.color ? '#fff' : p.card) : p.muted}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

// 🔥 and the number of days in a row. Grey at zero, so a live streak stands out.
export function Flame({ days, big }: { days: number; big?: boolean }) {
  const p = usePalette();
  const on = days > 0;
  const scale = useState(() => new Animated.Value(1))[0];
  const before = useRef(days);
  useEffect(() => {
    if (days > before.current) {
      scale.setValue(1.45);
      Animated.spring(scale, { toValue: 1, friction: 3.5, tension: 90, useNativeDriver: true }).start();
    }
    before.current = days;
  }, [days, scale]);
  return (
    <Animated.View accessibilityLabel={`Streak ${days}`} style={[styles.flame, { backgroundColor: on ? `${p.warn}2E` : p.track, transform: [{ scale }] }]}>
      <Ionicons name={on ? 'flame' : 'flame-outline'} size={big ? 20 : 15} color={on ? '#F0812B' : p.muted} />
      <T size={big ? size.lg : size.sm} bold color={on ? p.text : p.muted} style={styles.numbers}>{days}</T>
    </Animated.View>
  );
}

// A number with its name under it.
export function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 1 }}>
      <T size={size.lg} bold color={color} lines={1} style={styles.numbers}>{value}</T>
      <T size={12} muted lines={1}>{label}</T>
    </View>
  );
}

// Initial in a colored circle: who a column or a line of activity belongs to.
export function Avatar({ name, color, diameter = 30 }: { name: string; color: string; diameter?: number }) {
  return (
    <View style={{ width: diameter, height: diameter, borderRadius: diameter / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text allowFontScaling={false} style={{ color: '#fff', fontWeight: '800', fontSize: diameter * 0.46 }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, padding: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, minHeight: 52 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, marginTop: 6 },
  iconButton: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  segmented: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segment: { flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  flame: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, paddingLeft: 6, paddingRight: 9, height: 28 },
  numbers: { fontVariant: ['tabular-nums'] },
  center: { alignItems: 'center', justifyContent: 'center' },
  button: { height: 52, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, marginRight: 8, marginBottom: 8, overflow: 'hidden' },
});
