// What makes a tick feel good: a pop of confetti out of the checkbox with the
// new streak floating up, and a bigger party when it was the last task of the
// day or a streak reaches a round number. One layer over every screen draws it.
// Each burst is a single native-driven value that all its pieces read from, so
// it stays smooth on slow phones and while the app is busy saving the tick.
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { tapAction } from '../lib/api';
import { liveHabits } from '../lib/habits';
import { applyLocally } from '../lib/local';
import { peek } from '../lib/remote-cache';
import { useStore } from '../lib/store';
import { memberColor, type as size, usePalette } from '../lib/theme';
import type { Action, HabitReport, Occurrence } from '../lib/types';
import { Icon, T, type IconName } from './ui';

/** A View on the screen: the checkbox the confetti comes out of. */
export type Place = ComponentRef<typeof View>;

interface Banner { icon: IconName; color: string; title: string; body: string }
interface Party { id: number; x: number; y: number; big: boolean; color: string; streak: number; banner?: Banner }

const MILESTONES = new Set([3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365]);
const isMilestone = (n: number) => MILESTONES.has(n) || (n > 365 && n % 100 === 0);

const PAPER = ['#FFC83D', '#F0812B', '#F26D9B', '#4FB3F6', '#8C6FF0'];
const STEPS = 10; // points along each piece's path; straight lines in between
const RANGE = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Piece { x: number[]; y: number[]; spin: number; flip: number; w: number; h: number; round: boolean; color: string }

// Thrown out at an angle, slowed by the air, pulled down by gravity.
function throwPiece(angle: number, speed: number, seconds: number, gravity: number, color: string): Piece {
  const drag = 2.6;
  const at = (t: number) => (1 - Math.exp(-drag * t)) / drag;
  const strip = Math.random() < 0.55;
  const w = rand(7, 11);
  return {
    x: RANGE.map((k) => Math.cos(angle) * speed * at(k * seconds)),
    y: RANGE.map((k) => Math.sin(angle) * speed * at(k * seconds) + (gravity * (k * seconds) ** 2) / 2),
    spin: rand(-540, 540),
    flip: rand(2, 5) * 180,
    w: strip ? w : w - 1,
    h: strip ? w * 1.7 : w - 1,
    round: !strip,
    color,
  };
}

function Bits({ pieces, v, x, y }: { pieces: Piece[]; v: Animated.Value; x: number; y: number }) {
  return (
    <>
      {pieces.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute', left: x - b.w / 2, top: y - b.h / 2, width: b.w, height: b.h,
            borderRadius: b.round ? b.w : 2, backgroundColor: b.color,
            opacity: v.interpolate({ inputRange: [0, 0.02, 0.7, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: v.interpolate({ inputRange: RANGE, outputRange: b.x }) },
              { translateY: v.interpolate({ inputRange: RANGE, outputRange: b.y }) },
              { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${b.spin}deg`] }) },
              { rotateX: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${b.flip}deg`] }) },
            ],
          }}
        />
      ))}
    </>
  );
}

function PartyView({ party, still, onEnd }: { party: Party; still: boolean; onEnd: (id: number) => void }) {
  const p = usePalette();
  const { width, height } = useWindowDimensions();
  const { big, color, banner } = party;
  const seconds = big ? 2.4 : 1.1;
  const [v] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));
  const [pieces] = useState(() => {
    if (still) return { out: [], left: [], right: [] };
    const colors = [color, color, ...PAPER];
    const pick = (i: number) => colors[i % colors.length];
    // Up and over in a fan, leaning towards the middle of the screen: the
    // checkboxes sit at the edge, where half of it would be lost.
    const lean = party.x < width * 0.35 ? 0.5 : party.x > width * 0.65 ? -0.5 : 0;
    const n = big ? 16 : 24;
    const out = Array.from({ length: n }, (_, i) =>
      throwPiece(-Math.PI / 2 + lean + ((i + Math.random()) / n - 0.5) * 2.9, rand(190, 560), big ? 1.3 : seconds, 430, pick(i)));
    // The big party also fires a cannon from each bottom corner.
    const cannon = (side: 1 | -1) => (big ? Array.from({ length: 20 }, (_, i) =>
      throwPiece(-Math.PI / 2 + side * rand(0.08, 0.62), rand(1.3, 3.4) * height, seconds, 520, pick(i))) : []);
    return { out, left: cannon(1), right: cannon(-1) };
  });

  useEffect(() => {
    const hold = banner ? 1900 : 500;
    Animated.parallel([
      Animated.timing(v, { toValue: 1, duration: seconds * 1000, easing: Easing.linear, useNativeDriver: true }),
      Animated.sequence([
        Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
        Animated.delay(hold),
        Animated.timing(pop, { toValue: 2, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    ]).start(() => onEnd(party.id));
  }, [banner, onEnd, party.id, pop, seconds, v]);

  const shown = pop.interpolate({ inputRange: [0, 0.4, 1.3, 2], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' });
  const ring = 64;
  return (
    <>
      {still ? null : (
        <Animated.View
          style={{
            position: 'absolute', left: party.x - ring / 2, top: party.y - ring / 2, width: ring, height: ring, borderRadius: ring / 2,
            borderWidth: 4, borderColor: color,
            opacity: v.interpolate({ inputRange: [0, big ? 0.16 : 0.4, 1], outputRange: [0.8, 0, 0] }),
            transform: [{ scale: v.interpolate({ inputRange: [0, big ? 0.16 : 0.4, 1], outputRange: [0.4, 1.5, 1.5] }) }],
          }}
        />
      )}
      <Bits pieces={pieces.out} v={v} x={party.x} y={party.y} />
      <Bits pieces={pieces.left} v={v} x={-6} y={height} />

      {!banner && party.streak > 1 ? (
        <Animated.View
          style={[styles.pill, {
            left: Math.min(Math.max(party.x - 20, 14), width - 150), top: Math.max(party.y - 66, 40),
            backgroundColor: p.card, borderColor: p.border, opacity: shown,
            transform: [
              { translateY: pop.interpolate({ inputRange: [0, 1, 2], outputRange: [26, 0, -26] }) },
              { scale: pop.interpolate({ inputRange: [0, 1, 2], outputRange: [0.5, 1, 0.9] }) },
            ],
          }]}
        >
          <Icon name="flame" size={17} color="#F0812B" />
          <T size={size.sm} bold>{party.streak} in a row</T>
        </Animated.View>
      ) : null}

      {banner ? (
        <View style={styles.middle}>
          <Animated.View
            accessibilityLiveRegion="polite"
            style={[styles.banner, {
              backgroundColor: p.card, borderColor: p.border, opacity: shown,
              transform: [{ scale: pop.interpolate({ inputRange: [0, 1, 2], outputRange: [0.4, 1, 0.92] }) }],
            }]}
          >
            <Animated.View
              style={[styles.medal, {
                backgroundColor: banner.color,
                transform: [{ rotate: pop.interpolate({ inputRange: [0, 1, 2], outputRange: ['-50deg', '0deg', '0deg'] }) }],
              }]}
            >
              <Icon name={banner.icon} size={42} color="#fff" />
            </Animated.View>
            <T size={size.xl} bold style={styles.centerText}>{banner.title}</T>
            <T size={size.sm} muted style={styles.centerText}>{banner.body}</T>
          </Animated.View>
        </View>
      ) : null}
      {/* This side flies in front of the card. */}
      <Bits pieces={pieces.right} v={v} x={width + 6} y={height} />
    </>
  );
}

type Celebrate = (party: Omit<Party, 'id' | 'x' | 'y'>, from: Place | null) => void;
const CelebrateContext = createContext<Celebrate>(() => {});

export function CelebrateProvider({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const [parties, setParties] = useState<Party[]>([]);
  const [still, setStill] = useState(false);
  const layer = useRef<Place>(null);
  const count = useRef(0);

  // "Remove animations" in the phone's settings: the words stay, the paper goes.
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  const celebrate = useCallback<Celebrate>((party, from) => {
    const add = (x: number, y: number) => {
      count.current += 1;
      const next = { ...party, id: count.current, x, y };
      // Quick ticks may overlap; a few at once is plenty.
      setParties((list) => [...list.slice(-3), next]);
    };
    if (!from || !layer.current) add(width / 2, height * 0.42);
    else {
      layer.current.measureInWindow((left, top) => {
        from.measureInWindow((x, y, w, h) => (w ? add(x - left + w / 2, y - top + h / 2) : add(width / 2, height * 0.42)));
      });
    }
  }, [width, height]);

  const end = useCallback((id: number) => setParties((list) => list.filter((q) => q.id !== id)), []);

  return (
    <CelebrateContext.Provider value={celebrate}>
      {children}
      <View ref={layer} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill}>
        {parties.map((party) => <PartyView key={party.id} party={party} still={still} onEnd={end} />)}
      </View>
    </CelebrateContext.Provider>
  );
}

const later = (ms: number, style: Haptics.ImpactFeedbackStyle) => setTimeout(() => Haptics.impactAsync(style).catch(() => {}), ms);

/** Marks a task and celebrates when that finishes it. `from` is the checkbox the confetti comes out of. */
export function useTick() {
  const p = usePalette();
  const { act, board, me, partner } = useStore();
  const celebrate = useContext(CelebrateContext);

  return useCallback((o: Occurrence, action: Action = tapAction(o), amount = 1, from: Place | null = null) => {
    void act(o, action, amount);
    if (!me || !board || o.status === 'done' || applyLocally(o, action, amount).status !== 'done') return;

    const color = memberColor(p, board.members.findIndex((m) => m.userId === me.userId));
    const late = o.date !== board.today;
    // The streaks this phone already has; the screens keep them fresh.
    const saved = peek<HabitReport>('habits');
    const before = saved && liveHabits(saved, board).habits.find((h) => h.taskIds.includes(o.taskId))?.people[me.userId]?.streak;
    const streak = late || before === undefined ? 0 : before + 1;
    const last = !late && me.done + 1 === me.total;
    let banner: Banner | undefined;
    if (last) {
      const left = partner ? partner.total - partner.done : 0;
      banner = {
        icon: 'trophy', color: '#F2A91C', title: 'All done today!',
        body: !partner || !partner.total ? 'Every task ticked. Enjoy the rest of your day.'
          : left ? `Every task ticked. ${partner.name} has ${left} left.` : `You and ${partner.name} both finished everything.`,
      };
    } else if (isMilestone(streak)) {
      banner = { icon: 'flame', color: '#F0812B', title: `${streak} in a row!`, body: o.taskName };
    }
    celebrate({ big: !!banner, color, streak, banner }, from);
    if (banner) [170, 300, 430].forEach((ms, i) => later(ms, i === 2 ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light));
  }, [act, board, celebrate, me, p, partner]);
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, paddingLeft: 9, paddingRight: 13,
    borderRadius: 17, borderWidth: 1, elevation: 4,
  },
  middle: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 30 },
  banner: { alignItems: 'center', gap: 6, borderRadius: 30, borderWidth: 1, paddingHorizontal: 28, paddingVertical: 26, minWidth: 240, maxWidth: 330, elevation: 10 },
  medal: { width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  centerText: { textAlign: 'center' },
});
