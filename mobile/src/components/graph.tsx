// The streak graph: one small square per day, a column per week, Monday on
// top, like GitHub's. All squares of one shade are a single path, so a screen
// full of graphs stays light on slow phones.
import { memo, useMemo } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { addDays, dayNumber, monthName } from '../lib/dates';
import { graphLetters, graphStart } from '../lib/habits';
import { usePalette, type Palette } from '../lib/theme';
import { T } from './ui';

type Shade = 'l1' | 'l2' | 'l3' | 'l4' | 'part' | 'missed' | 'off' | 'none' | 'excused' | 'open';

const SHADE: Record<string, Shade> = {
  D: 'l4', P: 'part', M: 'missed', E: 'excused', W: 'off', O: 'open', '.': 'off', '': 'none',
  0: 'missed', 1: 'l1', 2: 'l2', 3: 'l3', 4: 'l4',
};

const paint = (p: Palette, color: string): Record<Shade, { fill: string; opacity: number; stroke?: string }> => ({
  l4: { fill: color, opacity: 1 },
  l3: { fill: color, opacity: 0.74 },
  l2: { fill: color, opacity: 0.52 },
  l1: { fill: color, opacity: 0.34 },
  part: { fill: color, opacity: 0.45 },
  missed: { fill: p.text, opacity: 0.17 },
  off: { fill: p.text, opacity: 0.06 },
  none: { fill: p.text, opacity: 0.025 },
  excused: { fill: 'none', opacity: 0.8, stroke: color },
  open: { fill: 'none', opacity: 1, stroke: color },
});

const square = (x: number, y: number, s: number, r: number) =>
  `M${x + r} ${y}h${s - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${s - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(s - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(s - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

interface GraphProps {
  from: string;
  days: string;
  today: string;
  color: string;
  /** Room to fill; the number of weeks follows from it. */
  width: number;
  cell?: number;
  gap?: number;
  months?: boolean;
  selected?: string | null;
  onPick?: (date: string, letter: string) => void;
}

const Squares = memo(function Squares({ letters, color, cell, gap, weeks }: {
  letters: string; color: string; cell: number; gap: number; weeks: number;
}) {
  const p = usePalette();
  const step = cell + gap;
  const paths = useMemo(() => {
    const out = {} as Record<Shade, string>;
    const r = Math.max(1.5, cell * 0.26);
    letters.split(',').forEach((letter, i) => {
      const shade = SHADE[letter] ?? 'none';
      const x = Math.floor(i / 7) * step;
      const y = (i % 7) * step;
      // Outlined squares are drawn half a line in, so they are not cut off.
      out[shade] = (out[shade] ?? '') + (shade === 'open' || shade === 'excused'
        ? square(x + 0.8, y + 0.8, cell - 1.6, r - 0.5) : square(x, y, cell, r));
    });
    return out;
  }, [letters, cell, step]);
  const colors = paint(p, color);
  return (
    <Svg width={weeks * step - gap} height={7 * step - gap}>
      {(Object.keys(paths) as Shade[]).map((shade) => (
        <Path
          key={shade}
          d={paths[shade]}
          fill={colors[shade].fill}
          opacity={colors[shade].opacity}
          stroke={colors[shade].stroke}
          strokeWidth={colors[shade].stroke ? 1.6 : 0}
        />
      ))}
    </Svg>
  );
});

export function Graph({ from, days, today, color, width, cell = 11, gap = 3, months, selected, onPick }: GraphProps) {
  const p = usePalette();
  const step = cell + gap;
  const weeks = Math.max(4, Math.floor((width + gap) / step));
  const letters = useMemo(() => graphLetters(from, days, today, weeks), [from, days, today, weeks]);
  const start = graphStart(today, weeks);

  // A month's name goes over the first column that starts in it, when the
  // next name is far enough away to leave room.
  const labels = useMemo(() => {
    if (!months) return [];
    const out: { column: number; text: string }[] = [];
    for (let c = 0; c < weeks; c++) {
      const monday = addDays(start, 7 * c);
      if (c === 0 ? dayNumber(monday) <= 14 : dayNumber(monday) <= 7) out.push({ column: c, text: monthName(monday).slice(0, 3) });
    }
    return out;
  }, [months, start, weeks]);

  const pick = (e: GestureResponderEvent) => {
    const column = Math.floor(e.nativeEvent.locationX / step);
    const row = Math.floor(e.nativeEvent.locationY / step);
    const i = column * 7 + row;
    if (row >= 0 && row < 7 && i >= 0 && i < letters.length) onPick?.(addDays(start, i), letters[i]);
  };

  const at = selected ? Math.round((Date.parse(selected) - Date.parse(start)) / 86_400_000) : -1;
  return (
    <View style={{ width: weeks * step - gap }}>
      {months ? (
        <View style={{ height: 18 }}>
          {labels.map((l) => (
            <T key={l.column} size={11} muted lines={1} style={{ position: 'absolute', left: Math.min(l.column * step, (weeks - 2) * step), width: 40 }}>{l.text}</T>
          ))}
        </View>
      ) : null}
      <View>
        <Squares letters={letters.join(',')} color={color} cell={cell} gap={gap} weeks={weeks} />
        {at >= 0 && at < letters.length ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
            <Svg width={weeks * step} height={7 * step}>
              <Rect
                x={Math.floor(at / 7) * step + 0.5} y={(at % 7) * step + 0.5} width={cell - 1} height={cell - 1}
                rx={cell * 0.26} fill="none" stroke={p.text} strokeWidth={2}
              />
            </Svg>
          </View>
        ) : null}
        {onPick ? (
          <View
            accessibilityLabel="Streak graph"
            style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
            onStartShouldSetResponder={() => true}
            onResponderRelease={pick}
          />
        ) : null}
      </View>
    </View>
  );
}

// What the shades mean; one line under the big graphs.
export function GraphKey({ color, overall }: { color: string; overall?: boolean }) {
  const p = usePalette();
  const colors = paint(p, color);
  const swatch = (shade: Shade) => (
    <View style={{
      width: 11, height: 11, borderRadius: 3, opacity: colors[shade].opacity,
      backgroundColor: colors[shade].fill === 'none' ? 'transparent' : colors[shade].fill,
      borderWidth: colors[shade].stroke ? 1.6 : 0, borderColor: colors[shade].stroke,
    }} />
  );
  if (overall) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <T size={12} muted style={{ marginRight: 2 }}>None</T>
        {(['missed', 'l1', 'l2', 'l3', 'l4'] as Shade[]).map((s) => <View key={s}>{swatch(s)}</View>)}
        <T size={12} muted style={{ marginLeft: 2 }}>All done</T>
      </View>
    );
  }
  const items: [Shade, string][] = [['l4', 'Done'], ['part', 'Partly'], ['missed', 'Missed'], ['excused', 'Excused'], ['off', 'Not due']];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 }}>
      {items.map(([shade, label]) => (
        <View key={shade} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {swatch(shade)}
          <T size={12} muted>{label}</T>
        </View>
      ))}
    </View>
  );
}
