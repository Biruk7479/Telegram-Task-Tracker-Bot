'use client';

// One calendar for both of you: each day has a bar per person (done, missed,
// still to come), and the chosen day lists its tasks next to it. Weeks run
// Monday to Sunday.
import { useEffect, useMemo, useState } from 'react';
import { apiService, type HistoryItem, type HistoryMember, type HistoryReport } from '../lib/api';
import { addMonths, dayNumber, longDate, monthTitle, monthWeeks, WEEKDAYS } from '../lib/days';
import { personColor } from './StreakGraph';

const isFailed = (i: HistoryItem) => !i.waived && (i.status === 'missed' || i.status === 'ignored');

function Bar({ day, color, future }: { day?: HistoryMember; color: string; future: boolean }) {
  if (!day?.items.length) return <span className="block h-1.5" />;
  const rest = Math.max(0, day.total - day.done - day.failed);
  const piece = (n: number, background: string, opacity: number) =>
    (n ? <span className="h-full rounded-full" style={{ flex: n, background, opacity }} /> : null);
  return (
    <span className="flex h-1.5 w-full gap-[2px]">
      {piece(day.done, color, 1)}
      {piece(day.failed, 'var(--miss)', 0.5)}
      {piece(rest, future ? color : 'var(--ink)', future ? 0.25 : 0.14)}
    </span>
  );
}

const statusText = (i: HistoryItem) => {
  if (i.waived && i.status !== 'done') return 'Not counted';
  const part = i.progress > 0 ? `${i.progress} of ${i.target}` : '';
  switch (i.status) {
    case 'done': return 'Done';
    case 'missed': return part || 'Said no';
    case 'ignored': return part || 'Missed';
    case 'excused': return 'Excused';
    case 'planned': return 'Planned';
    default: return part || 'Still open';
  }
};

const summary = (day: HistoryMember, future: boolean) => {
  if (!day.items.length) return 'Nothing due';
  if (future) return `${day.items.length} task${day.items.length === 1 ? '' : 's'}`;
  return [`${day.done} of ${day.total} done`, day.waived ? `${day.waived} not counted` : '', day.penalty ? `−${day.penalty} pts` : '']
    .filter(Boolean).join(' · ');
};

function DayList({ name, color, day, future }: { name: string; color: string; day: HistoryMember; future: boolean }) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <span className="h-3 w-3 rounded-full" style={{ background: color }} />
        <h4 className="font-semibold text-gray-900 dark:text-white">{name}</h4>
        <span className="ml-auto text-sm tabular-nums text-gray-600 dark:text-gray-400">{summary(day, future)}</span>
      </div>
      <ul className="mt-2 divide-y divide-gray-200/70 dark:divide-gray-700/50">
        {day.items.map((i) => (
          <li key={i.taskId} className="flex items-center gap-3 py-2">
            <span
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-md border-2 text-[11px] font-bold text-white"
              style={{ borderColor: i.status === 'done' ? color : isFailed(i) ? 'var(--miss)' : 'rgba(128,128,128,0.45)', background: i.status === 'done' ? color : 'transparent' }}
            >
              {i.status === 'done' ? '✓' : isFailed(i) ? <span style={{ color: 'var(--miss)' }}>✕</span> : ''}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-gray-900 dark:text-gray-100">{i.name}</span>
              <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{[i.time, i.area].filter(Boolean).join(' · ')}</span>
            </span>
            <span
              className={`whitespace-nowrap text-xs ${i.status === 'done' ? 'font-semibold text-gray-900 dark:text-white' : isFailed(i) ? 'font-semibold' : 'text-gray-500 dark:text-gray-400'}`}
              style={isFailed(i) ? { color: 'var(--miss)' } : undefined}
            >
              {statusText(i)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Calendar() {
  // Empty until the server has said what today is.
  const [today, setToday] = useState('');
  const [month, setMonth] = useState('');
  const [selected, setSelected] = useState('');
  const [data, setData] = useState<{ month: string; report: HistoryReport } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    apiService.getBoard()
      .then((b) => { setToday(b.today); setMonth(b.today.slice(0, 7)); setSelected(b.today); })
      .catch(() => setFailed(true));
  }, []);

  const weeks = useMemo(() => (month ? monthWeeks(month) : []), [month]);
  useEffect(() => {
    if (!weeks.length) return;
    let alive = true;
    const load = () => apiService.getHistory(weeks[0][0], weeks[weeks.length - 1][6])
      .then((report) => { if (alive) { setData({ month, report }); setToday(report.today); setFailed(false); } })
      .catch(() => { if (alive) setFailed(true); });
    load();
    // Ticks made in the app show up without reloading the page.
    const timer = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => { alive = false; clearInterval(timer); };
  }, [weeks, month]);

  const days = useMemo(() => new Map(data?.report.days.map((d) => [d.date, d.members])), [data]);
  const members = data?.report.members ?? [];
  const chosen = days.get(selected);

  const go = (n: number) => {
    const next = addMonths(month, n);
    setMonth(next);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  };

  if (!month || !data) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-lg dark:border-gray-800 dark:bg-gray-900">
        <p className="text-sm text-gray-500 dark:text-gray-400">{failed ? 'Couldn’t load the calendar. Reload the page to try again.' : 'Loading the calendar…'}</p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-lg dark:border-gray-800 dark:bg-gray-900 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-xl font-semibold tracking-tight text-gray-900 dark:text-white">{monthTitle(month)}</h2>
        {month !== today.slice(0, 7) || selected !== today ? (
          <button onClick={() => { setMonth(today.slice(0, 7)); setSelected(today); }} className="rounded-lg px-3 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-800">Today</button>
        ) : null}
        {([[-1, 'Previous month', 'M15 5l-7 7 7 7'], [1, 'Next month', 'M9 5l7 7-7 7']] as const).map(([n, label, d]) => (
          <button key={n} onClick={() => go(n)} aria-label={label} className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-900 transition hover:brightness-95 dark:bg-gray-800 dark:text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div>
          <div className="grid grid-cols-7">
            {WEEKDAYS.map((d) => <div key={d} className="py-2 text-center text-xs font-semibold text-gray-600 dark:text-gray-400">{d.slice(0, 3)}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {weeks.flat().map((date) => {
              const day = days.get(date);
              const isToday = date === today;
              const isSelected = date === selected;
              const ready = data.month === month || day;
              return (
                <button
                  key={date}
                  onClick={() => setSelected(date)}
                  aria-label={`${longDate(date)}${isToday ? ', today' : ''}`}
                  aria-pressed={isSelected}
                  className={`day-cell flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 px-1.5 pb-2 pt-1.5 transition sm:px-2 ${date.slice(0, 7) === month ? '' : 'opacity-40'} ${
                    isSelected ? 'border-gray-900 bg-black/5 dark:border-white dark:bg-white/10' : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5'}`}
                >
                  <span className={`flex h-7 min-w-[1.75rem] items-center justify-center rounded-full px-1 text-sm tabular-nums ${
                    isToday ? 'bg-gray-900 font-bold text-white dark:bg-white dark:text-gray-900' : 'text-gray-900 dark:text-gray-100'}`}
                  >
                    {dayNumber(date)}
                  </span>
                  {members.map((m, i) => <Bar key={m.userId} day={ready ? day?.[m.userId] : undefined} color={personColor(i)} future={date > today} />)}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400">
            {members.map((m, i) => <span key={m.userId} className="inline-flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full" style={{ background: personColor(i) }} />{m.name} done</span>)}
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full" style={{ background: 'var(--miss)', opacity: 0.5 }} />missed</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full" style={{ background: 'var(--ink)', opacity: 0.14 }} />open or not counted</span>
          </div>
        </div>

        <div className="min-w-0">
          <h3 className="mb-3 text-lg font-semibold text-gray-900 dark:text-white">{longDate(selected)}{selected === today ? ' (today)' : ''}</h3>
          <div className="space-y-5">
            {chosen ? members.map((m, i) => (
              <DayList key={m.userId} name={m.name} color={personColor(i)} day={chosen[m.userId]} future={selected > today} />
            )) : <p className="text-sm text-gray-500 dark:text-gray-400">{failed ? 'Couldn’t load this day.' : 'Loading…'}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
