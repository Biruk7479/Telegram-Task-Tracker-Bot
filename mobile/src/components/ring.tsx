// The Lizen ring: your two halves of today, one piece per task, like the L|Z
// logo. Lily's side fills down the left in green, Zen's down the right in blue.
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { memberColor, type as size, usePalette } from '../lib/theme';
import type { Member } from '../lib/types';
import { Icon, T } from './ui';

const D = 132;
const STROKE = 12;
const R = (D - STROKE) / 2;
const EDGE = 7; // degrees left empty at the top and bottom, between the halves
const GAP = 4;

const point = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return `${(D / 2 + R * Math.sin(a)).toFixed(2)} ${(D / 2 - R * Math.cos(a)).toFixed(2)}`;
};

// 0 none, 0.5 partly, 1 done, finished pieces first so the side fills from the top.
const piecesOf = (m: Member | undefined) =>
  (m?.items ?? []).map((o) => (o.status === 'done' ? 1 : o.progress > 0 ? 0.5 : 0)).sort((a, b) => b - a);

function Half({ member, side, color, track }: { member: Member | undefined; side: 1 | -1; color: string; track: string }) {
  const pieces = piecesOf(member);
  const key = pieces.join();
  const paths = useMemo(() => {
    const list = key ? key.split(',').map(Number) : [0];
    const each = (180 - 2 * EDGE - (list.length - 1) * GAP) / list.length;
    const cap = ((STROKE / 2) / R) * (180 / Math.PI);
    const round = each > 2 * cap + 1;
    const out: Record<string, string> = { 0: '', 0.5: '', 1: '' };
    list.forEach((piece, i) => {
      const a = EDGE + i * (each + GAP) + (round ? cap : 0);
      const b = EDGE + i * (each + GAP) + each - (round ? cap : 0);
      out[piece] += `M${point(side * a)}A${R} ${R} 0 0 ${side === 1 ? 1 : 0} ${point(side * b)}`;
    });
    return { out, round };
  }, [key, side]);
  const line = { fill: 'none', strokeWidth: STROKE, strokeLinecap: paths.round ? 'round' : 'butt' } as const;
  return (
    <>
      {paths.out[0] ? <Path d={paths.out[0]} stroke={track} {...line} /> : null}
      {paths.out[0.5] ? <Path d={paths.out[0.5]} stroke={color} opacity={0.45} {...line} /> : null}
      {paths.out[1] ? <Path d={paths.out[1]} stroke={color} {...line} /> : null}
    </>
  );
}

export function DuoRing({ members }: { members: Member[] }) {
  const p = usePalette();
  const [right, left] = members;
  const done = members.reduce((n, m) => n + m.done, 0);
  const total = members.reduce((n, m) => n + m.total, 0);
  const all = total > 0 && done === total;
  return (
    <View style={{ width: D, height: D, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${done} of ${total} done today`}>
      <Svg width={D} height={D} style={{ position: 'absolute' }}>
        <Half member={right} side={1} color={memberColor(p, 0)} track={p.track} />
        <Half member={left} side={-1} color={memberColor(p, 1)} track={p.track} />
      </Svg>
      {all ? <Icon name="checkmark-done" size={44} color={p.good} /> : (
        <>
          <T size={size.xxl} bold style={{ lineHeight: 38, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{done}</T>
          <T size={12} muted>of {total} done</T>
        </>
      )}
    </View>
  );
}
