// The glass look: a soft, colorful backdrop that every card, sheet and the tab
// bar blur through. On Android the backdrop must live in a BlurTargetView, and
// each BlurView points at it through context. Phones before Android 12 cannot
// blur, so they get the backdrop and clear glass without the blur machinery.
import { BlurTargetView, BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { createContext, useContext, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { BLUR_SUPPORTED, dark as darkPalette, usePalette, useThemeMode } from '../lib/theme';

type Target = RefObject<ComponentRef<typeof View> | null>;

const GlassContext = createContext<Target | null>(null);

// "#RRGGBB" → "rgba(r, g, b, a)" for gradient stops.
const rgba = (hex: string, alpha: number) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

// A soft glow: one radial gradient, strongest in the middle. (It used to be
// ten stacked translucent circles, which slow phones had to repaint, all
// thirty of them, on every frame.)
function Blob({ color, size, x, y }: { color: string; size: number; x: number; y: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size,
        backgroundImage: `radial-gradient(circle closest-side, ${rgba(color, 0.6)} 0%, ${rgba(color, 0.38)} 50%, ${rgba(color, 0.1)} 88%, ${rgba(color, 0)} 100%)`,
      }}
    />
  );
}

// Wraps the whole app: the backdrop behind, everything else on top. Only the
// frosted-blur style needs the backdrop inside a BlurTargetView.
export function GlassProvider({ children }: { children: ReactNode }) {
  const p = usePalette();
  const { surface } = useThemeMode();
  const target = useRef<ComponentRef<typeof View>>(null);
  const { width, height } = useWindowDimensions();
  const [b1, b2, b3] = p.blobs;
  const backdrop = surface === 'solid' ? (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: p.bg }]} />
  ) : (
    <>
      <LinearGradient colors={p.backdrop} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Blob color={b1} size={width * 1.1} x={width * 0.1} y={height * 0.12} />
      <Blob color={b2} size={width * 1.0} x={width * 0.95} y={height * 0.45} />
      <Blob color={b3} size={width * 0.9} x={width * 0.2} y={height * 0.85} />
    </>
  );
  const blur = surface === 'blur' && BLUR_SUPPORTED;
  return (
    <GlassContext.Provider value={blur ? target : null}>
      {blur ? (
        <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>{backdrop}</BlurTargetView>
      ) : (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>{backdrop}</View>
      )}
      {children}
    </GlassContext.Provider>
  );
}

// The frosted fill for a rounded container: put it first inside the container.
// Follows the chosen style: solid = opaque card, glass = clear translucent
// pane, blur = frosted pane that blurs the backdrop.
export function GlassFill({ strong, plain }: { strong?: boolean; plain?: boolean }) {
  const p = usePalette();
  const { surface } = useThemeMode();
  const target = useContext(GlassContext);
  const isDark = p === darkPalette;
  if (surface === 'solid') {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: p.card }]} />;
  }
  return (
    <>
      {target && !plain && surface === 'blur' && BLUR_SUPPORTED ? (
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={isDark ? 45 : 55}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: strong ? p.glassStrong : p.glass }]} />
    </>
  );
}
