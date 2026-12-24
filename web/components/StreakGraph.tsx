'use client';

// The streak graph: a square per day, a column per week, Monday on top, like
// GitHub's. Hover (or tap) a day to read it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, dayNumber, daysBetween, MONTHS, shortDate, weekIndex } from '../lib/days';

export const personColor = (index: number) => (index === 0 ? 'var(--zen)' : 'var(--lily)');

const TEXT: Record<string, string> = {
  D: 'Done', P: 'Partly done', M: 'Missed', E: 'Excused', W: 'Not counted', O: 'Still open', '.': 'Not due', '': 'Not started yet',
  0: 'Nothing done', 1: 'Some done', 2: 'Half done', 3: 'Most done', 4: 'All done',
};

interface Paint { fill: string; opacity: number; stroke?: string }
const paint = (letter: string, color: string): Paint => {
  switch (letter) {
    case 'D': case '4': return { fill: color, opacity: 1 };
    case '3': return { fill: color, opacity: 0.74 };
    case '2': return { fill: color, opacity: 0.52 };
    case 'P': return { fill: color, opacity: 0.45 };
    case '1': return { fill: color, opacity: 0.34 };
    case 'M': case '0': return { fill: 'var(--ink)', opacity: 0.17 };
    case 'O': return { fill: 'transparent', opacity: 1, stroke: color };
    case 'E': return { fill: 'transparent', opacity: 0.75, stroke: color };
    case '': return { fill: 'var(--ink)', opacity: 0.025 };
    default: return { fill: 'var(--ink)', opacity: 0.07 };
  }
};

export function StreakGraph({ from, days, today, color, cell = 12, gap = 3, months = false, label }: {
  from: string; days: string; today: string; color: string; cell?: number; gap?: number; months?: boolean;
  /** What the graph is of, for screen readers. */
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  const step = cell + gap;
  const weeks = Math.max(4, Math.min(53, Math.floor((width + gap) / step)));
  const start = addDays(today, -weekIndex(today) - 7 * (weeks - 1));
  const squares = useMemo(() => {
    const offset = daysBetween(from, start);
    return Array.from({ length: daysBetween(start, today) + 1 }, (_, i) => days[offset + i] ?? '');
  }, [from, days, start, today]);
  const labels = useMemo(() => {
    const out: { x: number; text: string }[] = [];
    for (let c = 0; months && c < weeks; c++) {
      const monday = addDays(start, 7 * c);
      if (dayNumber(monday) <= (c === 0 ? 14 : 7)) out.push({ x: Math.min(c, weeks - 2) * step, text: MONTHS[Number(monday.slice(5, 7)) - 1].slice(0, 3) });
    }
    return out;
  }, [months, weeks, start, step]);

  const top = months ? 18 : 0;
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left) / step) * 7 + Math.floor((e.clientY - r.top - top) / step);
    setAt(e.clientY - r.top >= top && i >= 0 && i < squares.length ? i : null);
  };

  return (
    <div ref={box} className="relative w-full">
      {width ? (
        <svg
          role="img" aria-label={label} width={weeks * step - gap} height={top + 7 * step - gap} className="block"
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)}
        >
          {labels.map((l) => <text key={l.x} x={l.x} y={10} fontSize={11} fill="currentColor" opacity={0.65}>{l.text}</text>)}
          {squares.map((letter, i) => {
            const c = paint(letter, color);
            const inset = c.stroke ? 0.8 : 0;
            return (
              <rect
                key={i} x={Math.floor(i / 7) * step + inset} y={top + (i % 7) * step + inset} width={cell - 2 * inset} height={cell - 2 * inset}
                rx={cell * 0.26} fill={c.fill} opacity={c.opacity} stroke={i === at ? 'var(--ink)' : c.stroke} strokeWidth={i === at ? 1.8 : c.stroke ? 1.6 : 0}
              />
            );
          })}
        </svg>
      ) : <div style={{ height: top + 7 * step - gap }} />}
      {at !== null ? (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md px-2 py-1 text-xs shadow-md"
          style={{
            background: 'var(--ink)', color: 'var(--paper)', top: top + (at % 7) * step - 30,
            left: Math.max(0, Math.min(Math.floor(at / 7) * step - 40, Math.max(0, width - 150))),
          }}
        >
          {shortDate(addDays(start, at))}: {TEXT[squares[at]] ?? ''}
        </div>
      ) : null}
    </div>
  );
}

export function GraphKey({ color, overall = false }: { color: string; overall?: boolean }) {
  const swatch = (letter: string) => {
    const c = paint(letter, color);
    return <span className="inline-block h-[11px] w-[11px] rounded-[3px]" style={{ background: c.fill, opacity: c.opacity, border: c.stroke ? `1.6px solid ${c.stroke}` : undefined }} />;
  };
  if (overall) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400">
        None {['0', '1', '2', '3', '4'].map((l) => <span key={l} className="inline-flex">{swatch(l)}</span>)} All done
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
      {([['D', 'Done'], ['P', 'Partly'], ['M', 'Missed'], ['E', 'Excused'], ['.', 'Not due']] as const).map(([l, name]) => (
        <span key={l} className="inline-flex items-center gap-1.5">{swatch(l)}{name}</span>
      ))}
    </span>
  );
}

// A flame and the number of days in a row; grey at zero.
export function Flame({ days, big = false }: { days: number; big?: boolean }) {
  const on = days > 0;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-semibold tabular-nums ${big ? 'px-3 py-1 text-lg' : 'px-2 py-0.5 text-sm'}`}
      style={{ background: on ? 'rgba(240,129,43,0.16)' : 'rgba(128,128,128,0.14)' }}
      title={`${days} in a row`}
    >
      <svg width={big ? 18 : 14} height={big ? 18 : 14} viewBox="0 0 24 24" fill={on ? 'var(--flame)' : 'currentColor'} opacity={on ? 1 : 0.45} aria-hidden="true">
        <path d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z" />
      </svg>
      {days}
    </span>
  );
}
