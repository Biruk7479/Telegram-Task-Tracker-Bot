'use client';

// Both streak graphs side by side with the longest running streaks; the full
// list, task by task, is on /streaks.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiService, type HabitReport } from '../lib/api';
import { Flame, GraphKey, personColor, StreakGraph } from './StreakGraph';

const TOP = 4;

export default function StreakOverview() {
  const [report, setReport] = useState<HabitReport | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    apiService.getHabits().then(setReport).catch(() => setFailed(true));
  }, []);

  if (!report) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-lg dark:border-gray-800 dark:bg-gray-900">
        <p className="text-sm text-gray-500 dark:text-gray-400">{failed ? 'Couldn’t load the streaks. Reload the page to try again.' : 'Loading the streaks…'}</p>
      </section>
    );
  }
  return (
    <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {report.members.map((m, i) => {
        const running = report.habits
          .filter((h) => (h.people[m.userId]?.streak ?? 0) > 0)
          .sort((a, b) => b.people[m.userId].streak - a.people[m.userId].streak)
          .slice(0, TOP);
        return (
          <div key={m.userId} className="rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-lg dark:border-gray-800 dark:bg-gray-900 dark:text-white sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ background: personColor(i) }} />
              <h3 className="mr-auto font-semibold">{m.name}’s streaks</h3>
              <Link href={`/streaks?who=${m.userId}`} className="text-sm font-semibold underline-offset-4 hover:underline">See every task</Link>
            </div>
            <StreakGraph from={m.from} days={m.days} today={report.today} color={personColor(i)} months label={`${m.name}: tasks done per day`} />
            <div className="mt-3"><GraphKey color={personColor(i)} overall /></div>
            {running.length ? (
              <ul className="mt-4 space-y-2">
                {running.map((h) => (
                  <li key={h.key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">{h.name}</span>
                    <Flame days={h.people[m.userId].streak} />
                  </li>
                ))}
              </ul>
            ) : <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">No streak running yet. One tick starts one.</p>}
          </div>
        );
      })}
    </section>
  );
}
