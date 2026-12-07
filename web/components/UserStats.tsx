'use client';

// One member's card: this week's points (both start on 100; each day is
// worth 15, shared over that day's tasks), what today could still cost,
// level and excuses left.
import { useEffect, useState } from 'react';
import { apiService, User, WeekScore } from '../lib/api';

interface UserStatsProps {
  userId: string;
  showStreaks?: boolean;
}

const mood = (points: number, start: number, atStake: number) => {
  if (points >= start && !atStake) return '✨ Nothing lost — perfect so far!';
  if (points >= start) return `✨ Nothing lost yet — ${atStake} points at stake today`;
  if (points >= start * 0.75) return atStake ? `💪 Holding on — ${atStake} more at stake today` : '💪 Holding on well';
  if (points >= start * 0.4) return atStake ? `😬 Slipping — tick today's tasks to save ${atStake}` : '😬 Slipping — no more misses';
  return atStake ? `🚨 In dare territory — ${atStake} more at stake today` : '🚨 In dare territory';
};

export default function UserStats({ userId }: UserStatsProps) {
  const [user, setUser] = useState<User | null>(null);
  const [score, setScore] = useState<WeekScore | null>(null);
  const [excusesLeft, setExcusesLeft] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([apiService.getUser(userId), apiService.getWeek().catch(() => null)])
      .then(([u, week]) => {
        if (!alive) return;
        setUser(u);
        const mine = week?.members.find((m) => m.userId === userId);
        setScore(mine?.score ?? (mine ? { points: mine.xp, start: 100, lost: 100 - mine.xp, atStake: 0, percent: 0, due: 0, done: 0, missed: 0, ignored: 0, excused: 0, pending: 0 } : null));
        setExcusesLeft(mine?.excusesLeft ?? null);
      })
      .catch((error) => console.error('Error loading user:', error))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [userId]);

  if (loading) {
    return (
      <div className="animate-pulse space-y-4 p-6 bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800">
        <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded w-32" />
        <div className="h-3 bg-gray-100 dark:bg-gray-800 rounded-full" />
        <div className="grid grid-cols-3 gap-3">
          <div className="h-16 bg-gray-100 dark:bg-gray-800 rounded-xl" />
          <div className="h-16 bg-gray-100 dark:bg-gray-800 rounded-xl" />
          <div className="h-16 bg-gray-100 dark:bg-gray-800 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg border border-gray-200 dark:border-gray-700 text-center">
        User not found
      </div>
    );
  }

  const start = score?.start ?? 100;
  const points = score?.points ?? user.weeklyXp ?? start;
  const fill = Math.max(0, Math.min(100, (points / start) * 100));
  const barColor = fill >= 75
    ? 'from-emerald-500 to-emerald-300'
    : fill >= 40 ? 'from-amber-500 to-amber-300' : 'from-rose-500 to-rose-300';

  return (
    <div className="bg-gradient-to-br from-white to-gray-50 dark:bg-gradient-to-br dark:from-gray-900 dark:to-black rounded-2xl shadow-lg border border-gray-200 dark:border-gray-800 p-6 sm:p-8">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h3 className="text-2xl md:text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">{user.username}</h3>
          <div className="text-sm font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider mt-1">
            Level {user.level}
          </div>
        </div>
        <div className="text-right">
          <div className="text-4xl sm:text-5xl font-bold tracking-tight text-gray-900 dark:text-white tabular-nums">{points}<span className="text-2xl text-gray-400"> pts</span></div>
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            {score?.lost ? `−${score.lost} this week` : `of ${start} this week`}
          </div>
        </div>
      </div>

      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 overflow-hidden shadow-inner">
        <div className={`h-3 bg-gradient-to-r ${barColor} transition-all duration-500 ease-out`} style={{ width: `${Math.max(2, fill)}%` }} />
      </div>
      <div className="text-sm text-gray-600 dark:text-gray-400 mt-2">{mood(points, start, score?.atStake ?? 0)}</div>

      <div className="grid grid-cols-3 gap-3 mt-6">
        <div className="bg-emerald-50 dark:bg-emerald-900/20 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800">
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{score ? `${score.done}/${score.due}` : '–'}</div>
          <div className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 uppercase tracking-wider mt-1">Tasks done</div>
        </div>
        <div className="bg-rose-50 dark:bg-rose-900/20 p-4 rounded-xl border border-rose-200 dark:border-rose-800">
          <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">{score ? score.missed + score.ignored : '–'}</div>
          <div className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 uppercase tracking-wider mt-1">Missed</div>
        </div>
        <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-xl border border-purple-200 dark:border-purple-800">
          <div className="text-2xl font-bold text-purple-600 dark:text-purple-400 tabular-nums">{excusesLeft ?? '–'}</div>
          <div className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 uppercase tracking-wider mt-1">Excuses left</div>
        </div>
      </div>
    </div>
  );
}
