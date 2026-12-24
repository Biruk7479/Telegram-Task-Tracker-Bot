'use client';

// Every repeating task with its streak graph and numbers, for each of you.
import { useEffect, useMemo, useState } from 'react';
import SiteNav from '../../components/SiteNav';
import { Flame, GraphKey, personColor, StreakGraph } from '../../components/StreakGraph';
import { apiService, type Habit, type HabitPerson, type HabitReport } from '../../lib/api';
import { shortDate, WEEKDAYS } from '../../lib/days';

function Numbers({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-4 gap-2">
      {items.map(([value, label]) => (
        <div key={label} className="text-center">
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          <dt className="text-xs text-gray-600 dark:text-gray-400">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

// How often it gets done on each weekday, Monday first.
function Weekdays({ person, color }: { person: HabitPerson; color: string }) {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {WEEKDAYS.map((name, i) => {
        const d = person.weekdays[(i + 1) % 7]; // the server's week starts on Sunday
        return (
          <div key={name} className="text-center" title={`${name}: done ${d.done} of ${d.due}`}>
            <div className="mb-1 h-4 text-[11px] tabular-nums text-gray-600 dark:text-gray-400">{d.due ? `${d.done}/${d.due}` : ''}</div>
            <div className="flex h-12 items-end overflow-hidden rounded-md" style={{ background: `color-mix(in srgb, var(--ink) ${d.due ? 8 : 3}%, transparent)` }}>
              {d.done ? <div className="w-full rounded-md" style={{ height: `${Math.max(10, (100 * d.done) / d.due)}%`, background: color }} /> : null}
            </div>
            <div className="mt-1 text-xs text-gray-600 dark:text-gray-400">{name.slice(0, 1)}</div>
          </div>
        );
      })}
    </div>
  );
}

function HabitCard({ habit, person, color, today }: { habit: Habit; person: HabitPerson; color: string; today: string }) {
  const [open, setOpen] = useState(false);
  const last = person.days[person.days.length - 1];
  const now = last === 'D' ? 'Done today' : last === 'O' ? 'Still open today' : person.next ? `Next ${shortDate(person.next)}` : '';
  return (
    <article className="min-w-0 rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-lg dark:border-gray-800 dark:bg-gray-900 dark:text-white">
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug">{habit.name}</h3>
          <p className="truncate text-sm text-gray-600 dark:text-gray-400">{[habit.area, habit.time, now].filter(Boolean).join(' · ')}</p>
        </div>
        <Flame days={person.streak} />
      </div>
      <StreakGraph from={person.from} days={person.days} today={today} color={color} label={`${habit.name}: streak ${person.streak}`} />
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-3 text-sm font-semibold underline-offset-4 hover:underline"
      >
        {open ? 'Hide numbers' : 'Show numbers'}
      </button>
      {open ? (
        <div className="mt-4 space-y-4">
          <Numbers items={[[String(person.streak), 'in a row'], [String(person.best), 'best'], [String(person.done), 'times done'], [person.rate === null ? '–' : `${person.rate}%`, 'of the time']]} />
          <Weekdays person={person} color={color} />
          <GraphKey color={color} />
        </div>
      ) : null}
    </article>
  );
}

export default function StreaksPage() {
  const [darkMode, setDarkMode] = useState(false);
  const [report, setReport] = useState<HabitReport | null>(null);
  const [failed, setFailed] = useState(false);
  const [who, setWho] = useState('');

  useEffect(() => {
    setDarkMode(document.documentElement.classList.contains('dark'));
    setWho(new URLSearchParams(window.location.search).get('who') ?? '');
    apiService.getHabits().then(setReport).catch(() => setFailed(true));
  }, []);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('darkMode', String(next));
  };

  const index = Math.max(0, report?.members.findIndex((m) => m.userId === who) ?? 0);
  const member = report?.members[index];
  const color = personColor(index);
  const habits = useMemo(
    () => (report && member ? report.habits.filter((h) => h.people[member.userId]) : []),
    [report, member],
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <header className="sticky top-0 z-50 border-b border-gray-200 bg-white/95 backdrop-blur-sm dark:border-gray-800 dark:bg-gray-950/95">
        <div className="container mx-auto flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6">
          <div>
            <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Lizen</h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">Build habits together</p>
          </div>
          <SiteNav active="streaks">
            <button
              onClick={toggleDarkMode}
              className="flex-shrink-0 rounded-lg bg-gray-100 p-2 text-gray-700 transition hover:bg-gray-200 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? '☀️' : '🌙'}
            </button>
          </SiteNav>
        </div>
      </header>

      <main className="container mx-auto max-w-6xl px-4 py-6 sm:py-8">
        {!report || !member ? (
          <p className="py-20 text-center text-gray-500 dark:text-gray-400">{failed ? 'Couldn’t load the streaks. Reload the page to try again.' : 'Loading the streaks…'}</p>
        ) : (
          <>
            <div className="mb-6 flex justify-center">
              <div className="inline-flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900" role="group" aria-label="Whose streaks">
                {report.members.map((m, i) => (
                  <button
                    key={m.userId}
                    aria-pressed={i === index}
                    onClick={() => { setWho(m.userId); window.history.replaceState(null, '', `/streaks?who=${m.userId}`); }}
                    className={`rounded-md px-6 py-2 text-sm font-semibold transition ${i === index ? 'text-white shadow-sm' : 'text-gray-600 dark:text-gray-400'}`}
                    style={i === index ? { background: i === 0 ? '#3b6fe0' : '#23855a' } : undefined}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            </div>

            <section className="mb-8 rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-lg dark:border-gray-800 dark:bg-gray-900 dark:text-white sm:p-6">
              <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                <h2 className="mr-auto text-xl font-semibold tracking-tight">All tasks together</h2>
                {([[member.streak, 'days in a row'], [member.best, 'best'], [member.done, 'tasks done']] as const).map(([n, label]) => (
                  <div key={label} className="text-center">
                    <div className="text-lg font-semibold tabular-nums">{n}</div>
                    <div className="text-xs text-gray-600 dark:text-gray-400">{label}</div>
                  </div>
                ))}
              </div>
              <StreakGraph key={member.userId} from={member.from} days={member.days} today={report.today} color={color} cell={14} months label={`${member.name}: tasks done per day`} />
              <div className="mt-3"><GraphKey color={color} overall /></div>
            </section>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {habits.map((h) => <HabitCard key={`${member.userId}-${h.key}`} habit={h} person={h.people[member.userId]} color={color} today={report.today} />)}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
