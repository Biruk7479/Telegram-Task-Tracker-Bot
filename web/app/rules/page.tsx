'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import SiteNav from '../../components/SiteNav';

export default function RulesPage() {
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    // Check for saved theme preference or default to light mode
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggleDarkMode = () => {
    setDarkMode(!darkMode);
    if (!darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {/* Header */}
      <header className="border-b border-gray-200 dark:border-gray-800 sticky top-0 z-50 bg-white/95 dark:bg-gray-950/95 backdrop-blur-sm">
        <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Lizen</h1>
              <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
                Build habits together
              </p>
            </div>
            
            <div className="flex items-center gap-2 min-w-0">
              {/* Dark Mode Toggle */}
              <button
                onClick={toggleDarkMode}
                className="p-2 rounded-lg bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 transition"
                title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {darkMode ? '☀️' : '🌙'}
              </button>
              
              <SiteNav active="rules" />
            </div>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-12 max-w-[1600px]">
        <div className="max-w-5xl mx-auto">
          {/* Hero Section */}
          <div className="text-center mb-12">
            <h1 className="text-5xl md:text-6xl font-extrabold text-gray-900 dark:text-white mb-4">
              Game Rules
            </h1>
            <p className="text-xl text-gray-600 dark:text-gray-400 max-w-2xl mx-auto">
              Everything you need to know about how the task tracking system works
            </p>
          </div>

          {/* Weekly XP System */}
          <section className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-8 mb-6 border border-gray-200 dark:border-gray-700">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">💯</div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Weekly Score
                </h2>
                <p className="text-gray-600 dark:text-gray-400">The foundation of the game</p>
              </div>
            </div>
            <div className="space-y-4 text-gray-700 dark:text-gray-300">
              <div className="flex items-start gap-3">
                <span className="text-blue-600 dark:text-blue-400 font-bold mt-1">•</span>
                <p className="text-lg">
                  You both start every week on <span className="px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded font-bold">100 points</span> and lose points for the tasks you don&apos;t do. Each day is worth <span className="font-bold">15 points</span>, shared out over that day&apos;s tasks
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-blue-600 dark:text-blue-400 font-bold mt-1">•</span>
                <p className="text-lg">
                  Weeks run <span className="font-bold text-blue-600 dark:text-blue-400">Monday to Sunday</span> and settle on <span className="font-bold text-blue-600 dark:text-blue-400">Monday at 6:00 AM</span>, once Sunday has closed (Ethiopia Time, UTC+3)
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-green-600 dark:text-green-400 font-bold mt-1">•</span>
                <p className="text-lg">
                  Ticking a task <span className="font-bold">saves</span> its points — from the app, a widget, the bot or this site
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-red-600 dark:text-red-400 font-bold mt-1">•</span>
                <p className="text-lg">
                  Anything still unticked when the day closes at 6:00 AM <span className="font-bold text-red-600 dark:text-red-400">costs you points</span>; there&apos;s no floor, so the score can go below zero
                </p>
              </div>
            </div>
          </section>

          {/* Task Completion Window */}
          <section className="bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 rounded-2xl shadow-lg p-8 mb-6 border-2 border-green-200 dark:border-green-800">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">⏰</div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Daily Completion Window
                </h2>
                <p className="text-gray-700 dark:text-gray-300">How long you have to complete tasks</p>
              </div>
            </div>
            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 mb-4">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4">The 6 AM Rule</h3>
              <div className="space-y-3 text-gray-700 dark:text-gray-300">
                <p className="text-lg">
                  Each day's tasks can be completed from <span className="font-bold text-green-600 dark:text-green-400">00:00 (midnight)</span> until <span className="font-bold text-green-600 dark:text-green-400">6:00 AM the next day</span>.
                </p>
                <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-4 font-mono text-sm">
                  <p className="mb-2 font-bold text-gray-900 dark:text-white">Example:</p>
                  <p>Sunday task scheduled for 8:00 PM</p>
                  <p className="text-green-600 dark:text-green-400">✓ Can complete: Sunday 00:00 - Monday 6:00 AM</p>
                  <p className="text-red-600 dark:text-red-400">✗ After Monday 6:00 AM: Too late, marked incomplete</p>
                </div>
              </div>
            </div>
            <div className="bg-yellow-50 dark:bg-yellow-900/20 rounded-xl p-4 border border-yellow-300 dark:border-yellow-700">
              <p className="text-yellow-800 dark:text-yellow-300 font-semibold">
                💡 Pro Tip: You have extra time until 6 AM the next morning to confirm tasks from the previous day!
              </p>
            </div>
          </section>

          {/* Task Confirmation */}
          <section className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-8 mb-6 border border-gray-200 dark:border-gray-700">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">✅</div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Task Confirmation
                </h2>
                <p className="text-gray-600 dark:text-gray-400">How to respond when tasks are due</p>
              </div>
            </div>
            <div className="space-y-4 text-gray-700 dark:text-gray-300">
              <p className="text-lg">
                When it's time for a task, the bot sends a message: <span className="font-semibold">"Did you complete this task?"</span>
              </p>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-5 border border-green-200 dark:border-green-800">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-2xl">✅</span>
                    <h3 className="font-bold text-lg text-green-700 dark:text-green-300">Click Yes</h3>
                  </div>
                  <p>Counts as done and costs nothing. Streak continues! Tap again to untick.</p>
                </div>
                <div className="bg-red-50 dark:bg-red-900/20 rounded-xl p-5 border border-red-200 dark:border-red-800">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-2xl">❌</span>
                    <h3 className="font-bold text-lg text-red-700 dark:text-red-300">Click No</h3>
                  </div>
                  <p>Costs ⅔ of the task&apos;s share. Streak resets to 0. Changed your mind? Switching to Yes before the day closes gives it back.</p>
                </div>
                <div className="bg-yellow-50 dark:bg-yellow-900/20 rounded-xl p-5 border border-yellow-200 dark:border-yellow-800">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-2xl">🙏</span>
                    <h3 className="font-bold text-lg text-yellow-700 dark:text-yellow-300">Click Excuse</h3>
                  </div>
                  <p>Costs nothing and your streak is kept. Only 2 excuses per week, so save them for real reasons.</p>
                </div>
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-5 border border-blue-200 dark:border-blue-800">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-2xl">➕</span>
                    <h3 className="font-bold text-lg text-blue-700 dark:text-blue-300">Counter tasks</h3>
                  </div>
                  <p>Tasks like &quot;2 job applications&quot; take ➕1 taps. Reaching the target counts as done; stopping short costs ⅔ of its share, like a No.</p>
                </div>
              </div>
              <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-5 border border-blue-200 dark:border-blue-800">
                <p className="text-lg">
                  <span className="font-bold">Advanced:</span> Use <code className="bg-white dark:bg-gray-800 px-2 py-1 rounded">/markdone</code> to complete tasks in advance without waiting for confirmation prompts.
                </p>
              </div>
            </div>
          </section>

          {/* Penalties - THE KEY RULE */}
          <section className="bg-gradient-to-br from-red-50 via-orange-50 to-yellow-50 dark:from-red-900/30 dark:via-orange-900/30 dark:to-yellow-900/30 rounded-2xl shadow-xl p-8 mb-6 border-4 border-red-300 dark:border-red-700">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">⚖️</div>
              <div>
                <h2 className="text-3xl font-bold text-red-600 dark:text-red-400 mb-2">
                  How each task counts
                </h2>
                <p className="text-red-700 dark:text-red-300 text-lg font-semibold">
                  🔥 Start on 100. Every day is worth 15. Skip a task and you lose its share.
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 mb-6 shadow-md">
              <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">A task&apos;s share</h3>
              <p className="text-gray-700 dark:text-gray-300 mb-4">
                15 ÷ the number of tasks you have that day. With 5 tasks each one is worth 3 points; with 7 tasks, about 2.1.
                So it&apos;s the <span className="font-bold">part of your day</span> you skip that counts, not how many tasks you have —
                ignoring a whole day costs everyone the same 15.
              </p>
              <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">What each answer costs</h3>
              <div className="divide-y divide-gray-200 dark:divide-gray-700 text-lg text-gray-700 dark:text-gray-300">
                <div className="flex justify-between py-3"><span>✅ Done</span><span className="font-mono font-bold text-green-600 dark:text-green-400">0</span></div>
                <div className="flex justify-between py-3"><span>🙏 Excused (2 per week)</span><span className="font-mono font-bold text-yellow-600 dark:text-yellow-400">0</span></div>
                <div className="flex justify-between py-3"><span>❌ Said No · ➕ counter short of its target</span><span className="font-mono font-bold text-red-600 dark:text-red-400">−⅔ share</span></div>
                <div className="flex justify-between py-3"><span>👻 Never answered by 6:00 AM</span><span className="font-mono font-bold text-red-600 dark:text-red-400">−1 share</span></div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-800 rounded-xl p-6 mb-6 shadow-md">
              <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Example</h3>
              <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-6 space-y-3 font-mono text-sm">
                <p>Monday: Zen has 7 tasks (each worth 15 ÷ 7 ≈ 2.1), Lily has 5 (each worth 15 ÷ 5 = 3).</p>
                <p>Zen ignores 2 tasks. Lily says No to Gym and ignores Bible.</p>
                <p className="ml-4">• Zen: 100 − 2.1 − 2.1 = <span className="font-bold">95.7</span></p>
                <p className="ml-4">• Lily: 100 − 2 − 3 = <span className="font-bold text-red-600 dark:text-red-400">95</span></p>
                <p>Both skipped 2 tasks, but 2 of 5 is more of Lily&apos;s day than 2 of 7 is of Zen&apos;s. If the week ended there, Lily would get the dare.</p>
                <p>Ignore a whole day and you lose 15, whoever you are. Ignore the whole week and you end on −5 — there&apos;s no floor.</p>
              </div>
            </div>

            <div className="mt-6 bg-gray-50 dark:bg-gray-900 rounded-xl p-5">
              <h4 className="font-bold text-lg text-gray-900 dark:text-white mb-3">Special Cases</h4>
              <div className="space-y-2 text-gray-700 dark:text-gray-300">
                <div className="flex gap-2">
                  <span>🤝</span>
                  <p>Shared (pooled) tasks have one result: if either of you does it, it counts for both; if it is missed, it counts against both</p>
                </div>
                <div className="flex gap-2">
                  <span>🔌</span>
                  <p>If the bot was down for a whole day, that day does not count: nobody could answer, so nobody is penalized</p>
                </div>
                <div className="flex gap-2">
                  <span>✏️</span>
                  <p>Editing or deleting a task never changes past days, and stops today&apos;s unanswered copy from counting</p>
                </div>
                <div className="flex gap-2">
                  <span>🛡️</span>
                  <p>One-time tasks tidy themselves away once their day has closed</p>
                </div>
              </div>
            </div>
          </section>

          {/* Weekly Winner */}
          <section className="bg-gradient-to-br from-purple-50 to-pink-50 dark:from-purple-900/30 dark:to-pink-900/30 rounded-2xl shadow-lg p-8 mb-6 border-2 border-purple-300 dark:border-purple-700">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">🏆</div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Weekly Competition
                </h2>
                <p className="text-gray-700 dark:text-gray-300 text-lg">Monday 6:00 AM showdown</p>
              </div>
            </div>
            <div className="space-y-4">
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <h3 className="font-bold text-xl text-purple-600 dark:text-purple-400 mb-3">The Winner</h3>
                <div className="space-y-2 text-gray-700 dark:text-gray-300">
                  <p className="text-lg flex items-start gap-2">
                    <span>👑</span>
                    <span>Person with <span className="font-bold text-purple-600 dark:text-purple-400">higher score</span> wins the week</span>
                  </p>
                  <p className="text-lg flex items-start gap-2">
                    <span>⬆️</span>
                    <span>Winner <span className="font-bold">levels up</span> (+1 level)</span>
                  </p>
                  <p className="text-lg flex items-start gap-2">
                    <span>🎁</span>
                    <span>The lower score gets a random <span className="font-bold">dare</span> from <a href="/dares" className="underline font-semibold">the dare list</a>, which you can both edit</span>
                  </p>
                </div>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <h3 className="font-bold text-xl text-green-600 dark:text-green-400 mb-3">Tie Scenarios</h3>
                <div className="space-y-2 text-gray-700 dark:text-gray-300">
                  <p className="text-lg flex items-start gap-2">
                    <span>⚖️</span>
                    <span>Same score → Both level up, no dare</span>
                  </p>
                  <p className="text-lg flex items-start gap-2">
                    <span>💯</span>
                    <span>Both still on 100 (perfect week) → Both level up!</span>
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Task Types */}
          <section className="bg-white dark:bg-gray-800 rounded-2xl shadow-lg p-8 mb-6 border border-gray-200 dark:border-gray-700">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">📋</div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Task Types
                </h2>
                <p className="text-gray-600 dark:text-gray-400">Different scheduling options</p>
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-900/20 dark:to-blue-800/20 p-5 rounded-xl border border-blue-200 dark:border-blue-800">
                <h3 className="font-bold text-xl text-blue-700 dark:text-blue-300 mb-2">Daily</h3>
                <p className="text-gray-700 dark:text-gray-300">Repeats every day at the same time. Must be confirmed by 6 AM the next day.</p>
              </div>
              <div className="bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-900/20 dark:to-purple-800/20 p-5 rounded-xl border border-purple-200 dark:border-purple-800">
                <h3 className="font-bold text-xl text-purple-700 dark:text-purple-300 mb-2">Weekly</h3>
                <p className="text-gray-700 dark:text-gray-300">Repeats on specific days of the week. Checked only on those days.</p>
              </div>
              <div className="bg-gradient-to-br from-indigo-50 to-indigo-100 dark:from-indigo-900/20 dark:to-indigo-800/20 p-5 rounded-xl border border-indigo-200 dark:border-indigo-800">
                <h3 className="font-bold text-xl text-indigo-700 dark:text-indigo-300 mb-2">Custom</h3>
                <p className="text-gray-700 dark:text-gray-300">Choose your own specific days (e.g., Mon, Wed, Fri). Flexible scheduling.</p>
              </div>
              <div className="bg-gradient-to-br from-orange-50 to-orange-100 dark:from-orange-900/20 dark:to-orange-800/20 p-5 rounded-xl border border-orange-200 dark:border-orange-800">
                <h3 className="font-bold text-xl text-orange-700 dark:text-orange-300 mb-2">One-time</h3>
                <p className="text-gray-700 dark:text-gray-300">Happens once on a specific date. Cannot be completed after the date passes.</p>
              </div>
              <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-800 p-5 rounded-xl border border-gray-300 dark:border-gray-600 md:col-span-2">
                <h3 className="font-bold text-xl text-gray-700 dark:text-gray-300 mb-2">Flexible</h3>
                <p className="text-gray-700 dark:text-gray-300">No schedule, no deadlines. Complete whenever you want. <span className="font-bold text-green-600 dark:text-green-400">Never causes penalties!</span></p>
              </div>
            </div>
          </section>

          {/* Tips for Success */}
          <section className="bg-gradient-to-br from-green-50 via-emerald-50 to-teal-50 dark:from-green-900/30 dark:via-emerald-900/30 dark:to-teal-900/30 rounded-2xl shadow-lg p-8 border-2 border-green-300 dark:border-green-700">
            <div className="flex items-start gap-4 mb-6">
              <div className="text-5xl">💡</div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                  Pro Tips
                </h2>
                <p className="text-gray-700 dark:text-gray-300">Strategies to win consistently</p>
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <div className="flex gap-3 mb-2">
                  <span className="text-2xl">⚡</span>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">Use /markdone</h3>
                </div>
                <p className="text-gray-700 dark:text-gray-300">Complete tasks early to skip confirmation prompts entirely</p>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <div className="flex gap-3 mb-2">
                  <span className="text-2xl">🎯</span>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">Confirm Same Day</h3>
                </div>
                <p className="text-gray-700 dark:text-gray-300">Aim to confirm tasks on the same day to avoid 6 AM deadlines</p>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <div className="flex gap-3 mb-2">
                  <span className="text-2xl">🔔</span>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">Enable Notifications</h3>
                </div>
                <p className="text-gray-700 dark:text-gray-300">Keep bot notifications on so you never miss task reminders</p>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <div className="flex gap-3 mb-2">
                  <span className="text-2xl">🔥</span>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">Build Streaks</h3>
                </div>
                <p className="text-gray-700 dark:text-gray-300">Complete tasks consistently to build and maintain streaks</p>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <div className="flex gap-3 mb-2">
                  <span className="text-2xl">⚖️</span>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">Understand the Penalty</h3>
                </div>
                <p className="text-gray-700 dark:text-gray-300">Answer every reminder — even a No costs less than ignoring it</p>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl p-5">
                <div className="flex gap-3 mb-2">
                  <span className="text-2xl">🚀</span>
                  <h3 className="font-bold text-lg text-gray-900 dark:text-white">Start Strong</h3>
                </div>
                <p className="text-gray-700 dark:text-gray-300">Save your 2 excuses for days that really need them</p>
              </div>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
