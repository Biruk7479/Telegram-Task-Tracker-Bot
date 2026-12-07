// Turns the widget settings (prefs.ts) plus light/dark into the concrete
// colors every widget draws with. Widgets only accept `#RRGGBB` and
// `rgba(r, g, b, a)` (with a space after each comma), so everything here
// produces exactly those forms.
import { dark as darkPalette, light as lightPalette, type Palette } from '../lib/theme';
import type { DayState } from '../lib/types';
import { ACCENTS, TEXT_SCALE, type WidgetPrefs } from './prefs';

type Hex = `#${string}`;
type Rgba = `rgba(${number}, ${number}, ${number}, ${number})`;
export type Color = Hex | Rgba;

export interface Look {
  dark: boolean;
  /** Card fill: a gradient (glass, color) or a flat color (solid). */
  bgFrom: Color;
  bgTo: Color;
  border: Color;
  /** Primary and secondary text. */
  text: Hex;
  sub: Hex;
  /** Dividers, empty bar tracks, unticked circles. */
  faint: Color;
  track: Color;
  /** Your color, and the same at low strength for chips and soft fills. */
  accent: Hex;
  accentSoft: Color;
  /** What goes on top of an accent-filled shape. */
  onAccent: Hex;
  partner: Hex;
  danger: Hex;
  warn: Hex;
  good: Hex;
  state: Record<DayState, Hex>;
  /** Text scale from the settings, and whether text needs a shadow to read on the wallpaper. */
  scale: number;
  shadow: boolean;
  palette: Palette;
}

const hexToRgb = (hex: string) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};

export const rgba = (hex: string, alpha: number): Rgba => {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

// Mix toward black (amount < 0) or white (amount > 0).
const shade = (hex: string, amount: number): Hex => {
  const [r, g, b] = hexToRgb(hex);
  const t = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  const mix = (c: number) => Math.round(c + (t - c) * k).toString(16).padStart(2, '0');
  return `#${mix(r)}${mix(g)}${mix(b)}`;
};

// Relative luminance (0 black – 1 white) and WCAG contrast ratio.
const luminance = (hex: string) => {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Blend two colors: k = 0 gives a, 1 gives b.
const mix = (a: string, b: string, k: number): Hex => {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return `#${x.map((c, i) => Math.round(c + (y[i] - c) * k).toString(16).padStart(2, '0')).join('')}`;
};

export const isHex = (s: unknown): s is Hex => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);

// memberIndex 0 = Zen (blue), 1 = Lily (green): the "member" accent follows it.
export function makeLook(prefs: WidgetPrefs, themeDark: boolean, memberIndex: number): Look {
  // A chosen Solid color decides light or dark text by itself, whatever the theme.
  const custom = prefs.background === 'solid' && isHex(prefs.solidColor) ? prefs.solidColor : null;
  const isDark = custom ? luminance(custom) < 0.18 : themeDark;
  const p = isDark ? darkPalette : lightPalette;
  const own = memberIndex === 0 ? p.zen : p.lily;
  const other = memberIndex === 0 ? p.lily : p.zen;
  const accent: Hex = prefs.accent === 'member' ? own : ACCENTS[prefs.accent][isDark ? 'dark' : 'light'];
  // Keep the partner visibly different from a custom accent.
  const partner: Hex = prefs.accent === 'member' || accent.toLowerCase() !== other.toLowerCase() ? other : p.warn;
  const alpha = prefs.opacity / 100;
  const scale = TEXT_SCALE[prefs.textSize];

  if (prefs.background === 'color') {
    const from = shade(accent, isDark ? -0.25 : 0);
    const to = shade(accent, isDark ? -0.5 : -0.28);
    return {
      dark: isDark,
      bgFrom: rgba(from, Math.max(alpha, 0.35)),
      bgTo: rgba(to, Math.max(alpha, 0.35)),
      border: rgba('#FFFFFF', 0.22),
      text: '#FFFFFF',
      sub: '#EAF0FF',
      faint: rgba('#FFFFFF', 0.22),
      track: rgba('#FFFFFF', 0.25),
      accent: '#FFFFFF',
      accentSoft: rgba('#FFFFFF', 0.2),
      onAccent: shade(accent, -0.15),
      partner: '#FFE7A3',
      danger: '#FFD0CB',
      warn: '#FFE7A3',
      good: '#D6FFE9',
      state: p.state,
      scale,
      shadow: alpha < 0.45,
      palette: p,
    };
  }

  if (custom) {
    const text: Hex = isDark ? '#FFFFFF' : '#17171A';
    // An accent that would vanish into the card falls back to the text color.
    const readable = contrast(accent, custom) >= 2.2;
    const mark: Hex = readable ? accent : text;
    return {
      dark: isDark,
      bgFrom: rgba(custom, alpha),
      bgTo: rgba(custom, alpha),
      border: isDark ? rgba('#FFFFFF', 0.12) : rgba('#000000', 0.06),
      text,
      sub: mix(text, custom, 0.32),
      faint: rgba(text, isDark ? 0.16 : 0.1),
      track: rgba(text, isDark ? 0.2 : 0.12),
      accent: mark,
      accentSoft: rgba(mark, isDark ? 0.24 : 0.14),
      onAccent: readable ? '#FFFFFF' : custom,
      partner: contrast(partner, custom) >= 2.2 ? partner : mix(text, custom, 0.2),
      danger: p.danger,
      warn: p.warn,
      good: p.good,
      state: p.state,
      scale,
      shadow: alpha < 0.3,
      palette: p,
    };
  }

  const base = isDark ? '#141416' : '#FFFFFF';
  const glass = prefs.background === 'glass';
  return {
    dark: isDark,
    bgFrom: rgba(base, glass ? Math.min(1, alpha + 0.08) : alpha),
    bgTo: rgba(base, glass ? Math.max(0, alpha - 0.12) : alpha),
    border: glass ? rgba('#FFFFFF', isDark ? 0.16 : 0.6) : rgba(isDark ? '#FFFFFF' : '#000000', isDark ? 0.08 : 0.05),
    text: isDark ? '#F4F3F0' : '#17171A',
    sub: isDark ? '#B9B6B0' : '#5C5A57',
    faint: isDark ? rgba('#FFFFFF', 0.1) : rgba('#1E2850', 0.08),
    track: isDark ? rgba('#FFFFFF', 0.14) : rgba('#1E2850', 0.1),
    accent,
    accentSoft: rgba(accent, isDark ? 0.24 : 0.14),
    onAccent: '#FFFFFF',
    partner,
    danger: p.danger,
    warn: p.warn,
    good: p.good,
    state: p.state,
    scale,
    shadow: alpha < 0.3,
    palette: p,
  };
}
