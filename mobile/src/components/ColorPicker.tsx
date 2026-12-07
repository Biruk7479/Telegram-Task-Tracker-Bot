// A colour picker made of plain views: a square for shade (left → right more
// colour, top → bottom darker) and a rainbow bar for hue. The thumbs and the
// swatch follow your finger every frame; onChange is called a few times a
// second while dragging (done = false) and once more on release (done = true),
// so whatever it redraws doesn't fall behind.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type GestureResponderEvent } from 'react-native';

type HSV = { h: number; s: number; v: number };

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function hexToHsv(hex: string): HSV {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: ((h * 60) + 360) % 360, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: HSV): `#${string}` {
  const f = (k: number) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  const to = (c: number) => Math.round(c * 255).toString(16).padStart(2, '0');
  return `#${to(f(5))}${to(f(3))}${to(f(1))}`;
}

const RAINBOW = ['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000'] as const;
const THROTTLE_MS = 120;

// Tracks a finger inside a box, as fractions 0–1 of its width and height.
function useDrag(onMove: (x: number, y: number, done: boolean) => void, onActive?: (active: boolean) => void) {
  const latest = useRef({ onMove, onActive });
  useEffect(() => {
    latest.current = { onMove, onActive };
  });

  // Made once; the ref is read only inside the touch handlers, never while
  // rendering, which the lint rule can't tell through the closure.
  /* eslint-disable react-hooks/refs */
  const [handlers] = useState(() => {
    const box = { w: 1, h: 1, x: 0, y: 0 };
    const at = (e: GestureResponderEvent, done: boolean) =>
      latest.current.onMove(clamp((e.nativeEvent.pageX - box.x) / box.w), clamp((e.nativeEvent.pageY - box.y) / box.h), done);
    const end = (e: GestureResponderEvent) => { at(e, true); latest.current.onActive?.(false); };
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        // Children don't take touches, so locationX/Y are relative to the box.
        box.x = e.nativeEvent.pageX - e.nativeEvent.locationX;
        box.y = e.nativeEvent.pageY - e.nativeEvent.locationY;
        latest.current.onActive?.(true);
        at(e, false);
      },
      onPanResponderMove: (e) => at(e, false),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
    const onLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
      box.w = e.nativeEvent.layout.width || 1;
      box.h = e.nativeEvent.layout.height || 1;
    };
    return { ...responder.panHandlers, onLayout };
  });
  /* eslint-enable react-hooks/refs */
  return handlers;
}

export function ColorPicker({ value, onChange, onDragging }: {
  value: string;
  onChange: (hex: `#${string}`, done: boolean) => void;
  /** True while a finger is on the picker, so the page can stop scrolling. */
  onDragging?: (dragging: boolean) => void;
}) {
  const [hsv, setHsv] = useState<HSV>(() => hexToHsv(value));
  const hsvRef = useRef(hsv);
  const sent = useRef({ at: 0, hex: value });

  // Follow outside changes (a preset tapped), but keep the hue of greys.
  useEffect(() => {
    if (value.toLowerCase() === hsvToHex(hsvRef.current).toLowerCase()) return;
    const next = hexToHsv(value);
    const keepHue = next.s === 0 || next.v === 0 ? { ...next, h: hsvRef.current.h } : next;
    hsvRef.current = keepHue;
    setHsv(keepHue);
  }, [value]);

  const update = (patch: Partial<HSV>, done: boolean) => {
    const next = { ...hsvRef.current, ...patch };
    hsvRef.current = next;
    setHsv(next);
    const hex = hsvToHex(next);
    const now = Date.now();
    if (done || now - sent.current.at >= THROTTLE_MS) {
      if (done || hex !== sent.current.hex) onChange(hex, done);
      sent.current = { at: now, hex };
    }
  };

  const square = useDrag((x, y, done) => update({ s: x, v: 1 - y }, done), onDragging);
  const hueBar = useDrag((x, _y, done) => update({ h: Math.min(359.9, x * 360) }, done), onDragging);
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const current = hsvToHex(hsv);

  return (
    <View style={{ gap: 14, width: '100%' }}>
      <View style={styles.square} {...square}>
        <View pointerEvents="none" style={styles.squareFill}>
          <LinearGradient colors={['#FFFFFF', pure]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(0,0,0,0)', '#000000']} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        </View>
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: current }]}
        />
      </View>
      <View style={styles.hue} {...hueBar}>
        <LinearGradient pointerEvents="none" colors={RAINBOW} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 14 }]} />
        <View pointerEvents="none" style={[styles.thumb, styles.hueThumb, { left: `${(hsv.h / 360) * 100}%`, backgroundColor: pure }]} />
      </View>
    </View>
  );
}

const THUMB = 28;
const styles = StyleSheet.create({
  square: { height: 170 },
  squareFill: { ...StyleSheet.absoluteFill, borderRadius: 18, overflow: 'hidden' },
  hue: { height: 28, borderRadius: 14, justifyContent: 'center' },
  thumb: {
    position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2,
    marginLeft: -THUMB / 2, marginTop: -THUMB / 2, borderWidth: 3, borderColor: '#FFFFFF',
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 4,
  },
  hueThumb: { top: '50%' },
});
