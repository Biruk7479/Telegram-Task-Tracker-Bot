'use client';

// Today at a glance for both of you: each person's checklist with times,
// what's done and what's overdue. Read-only here; ticking happens in the app,
// the widgets or Telegram. Refreshes every minute.
import { useEffect, useState } from 'react';
import { apiService, type Board, type BoardItem } from '../lib/api';

// Days run 06:00 → 06:00, so times are compared as minutes since 06:00: a
// 21:00 task is overdue at 00:30, a 07:00 one is not yet due at 05:00.
const toMinutes = (t?: string) => {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  return (h * 60 + m - 360 + 1440) % 1440;
};

function StatusIcon({ item, overdue }: { item: BoardItem; overdue: boolean }) {
  const base = 'h-5 w-5 flex-shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold';
  if (item.status === 'done') return <span className={`${base} bg-emerald-500 text-white`}>✓</span>;
  if (item.status === 'excused') return <span className={`${base} border-2 border-dashed border-gray-400 text-gray-400`}>–</span>;
  if (item.status === 'missed' || item.status === 'ignored') return <span className={`${base} border-2 border-red-500 text-red-500`}>✕</span>;
  return <span className={`${base} border-2 ${overdue ? 'border-red-400' : 'border-gray-300 dark:border-gray-600'}`} />;
}

export default function TodayPanel() {
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => apiService.getBoard()
      .then((b) => { if (alive) { setBoard(b); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    load();
    const timer = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  if (!board) {
    return (
      <section className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg border border-gray-200 dark:border-gray-800 p-6 mb-8">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {failed ? "Couldn't load today's tasks — the server may be waking up. Trying again in a minute." : "Loading today's tasks…"}
        </p>
      </section>
    );
  }

  const nowMin = toMinutes(board.now) ?? 0;
  const dateLabel = new Date(`${board.today}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg border border-gray-200 dark:border-gray-800 p-5 sm:p-6 mb-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h2 className="text-xl font-semibold tracking-tight text-gray-900 dark:text-white">Today</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">{dateLabel}</p>
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        {board.members.map((m) => {
          const fraction = m.total ? m.done / m.total : 0;
          return (
            <div key={m.userId}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-gray-900 dark:text-white">{m.name}</h3>
                <span className="text-sm tabular-nums text-gray-600 dark:text-gray-300">
                  {m.done}/{m.total} done · week {m.weeklyXp}%
                </span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${Math.round(fraction * 100)}%` }} />
              </div>
              {m.items.length ? (
                <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-800">
                  {m.items.map((item) => {
                    const due = toMinutes(item.time);
                    const overdue = item.status === 'pending' && due !== null && due < nowMin;
                    const counter = item.target > 1;
                    return (
                      <li key={item._id} className="py-2 flex items-center gap-3">
                        <StatusIcon item={item} overdue={overdue} />
                        <span className={`flex-1 min-w-0 truncate text-sm ${item.status === 'done' ? 'text-gray-400 line-through' : 'text-gray-800 dark:text-gray-200'}`}>
                          {item.taskName}
                        </span>
                        <span className={`text-xs tabular-nums whitespace-nowrap ${overdue ? 'text-red-500 font-medium' : 'text-gray-500 dark:text-gray-400'}`}>
                          {counter ? `${item.progress}/${item.target} ${item.unit} · ` : ''}{item.time ?? ''}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">Nothing planned today.</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">Tick tasks off in the app, from your home-screen widgets, or in Telegram.</p>
    </section>
  );
}
