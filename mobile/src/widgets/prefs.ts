// How the home-screen widgets look, chosen on the app's Widgets screen and
// shared by every placed widget: theme, background style, transparency (like
// Samsung's widget transparency slider), accent color, text size, and whether
// finished tasks stay in the list. Read from the headless widget task too, so
// it only uses AsyncStorage.
import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFS_KEY = 'lizen.widgetPrefs';

export type WidgetTheme = 'system' | 'light' | 'dark';
export type WidgetBackground = 'glass' | 'solid' | 'color';
export type TextSize = 'small' | 'medium' | 'large';
export type AccentName = 'member' | 'blue' | 'green' | 'purple' | 'pink' | 'orange' | 'teal' | 'red';

export interface WidgetPrefs {
  theme: WidgetTheme;
  background: WidgetBackground;
  /** 0 = fully see-through, 100 = opaque. */
  opacity: number;
  accent: AccentName;
  /** Card color for the Solid background, as #RRGGBB; null = white or black by theme. */
  solidColor: string | null;
  textSize: TextSize;
  showCompleted: boolean;
}

export const DEFAULT_PREFS: WidgetPrefs = {
  theme: 'system',
  background: 'glass',
  opacity: 70,
  accent: 'member',
  solidColor: null,
  textSize: 'medium',
  showCompleted: true,
};

// Each accent in light and dark; "member" follows your color (Zen blue, Lily green).
export const ACCENTS: Record<Exclude<AccentName, 'member'>, { label: string; light: `#${string}`; dark: `#${string}` }> = {
  blue: { label: 'Blue', light: '#3B6FE0', dark: '#6E95F0' },
  green: { label: 'Green', light: '#23A26D', dark: '#4CC28C' },
  purple: { label: 'Purple', light: '#7B5CE5', dark: '#A08BFF' },
  pink: { label: 'Pink', light: '#E0457B', dark: '#FF7AA8' },
  orange: { label: 'Orange', light: '#E8772E', dark: '#FFA05C' },
  teal: { label: 'Teal', light: '#139A9A', dark: '#3CCFCF' },
  red: { label: 'Red', light: '#D9483B', dark: '#F07065' },
};

// Ready-made Solid colors: deep ones get light text, pale ones dark text.
export const SOLID_PRESETS: { label: string; color: `#${string}` }[] = [
  { label: 'Midnight', color: '#1B2233' },
  { label: 'Navy', color: '#1F3A64' },
  { label: 'Forest', color: '#1F4D3A' },
  { label: 'Plum', color: '#4A2648' },
  { label: 'Wine', color: '#6E2435' },
  { label: 'Cocoa', color: '#4A3428' },
  { label: 'Sky', color: '#DCEAFB' },
  { label: 'Mint', color: '#DDF3E7' },
  { label: 'Lavender', color: '#E9E3FA' },
  { label: 'Blush', color: '#FADDE3' },
  { label: 'Peach', color: '#FDE4D2' },
  { label: 'Butter', color: '#FFF3C7' },
];

export const TEXT_SCALE: Record<TextSize, number> = { small: 0.88, medium: 1, large: 1.14 };

export async function loadWidgetPrefs(): Promise<WidgetPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<WidgetPrefs>) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export const saveWidgetPrefs = (prefs: WidgetPrefs) => AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
