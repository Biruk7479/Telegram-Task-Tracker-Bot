'use client';

import { useState, useEffect } from 'react';
import Calendar from '../components/Calendar';
import UserStats from '../components/UserStats';
import StreakOverview from '../components/StreakOverview';
import TaskList from '../components/TaskList';
import SiteNav from '../components/SiteNav';
import TodayPanel from '../components/TodayPanel';

export default function Home() {
  const [selectedView, setSelectedView] = useState<'calendar' | 'tasks'>('calendar');
  const [darkMode, setDarkMode] = useState(false);

  // The saved choice is applied before the first paint (see layout.tsx).
  useEffect(() => {
    setDarkMode(document.documentElement.classList.contains('dark'));
  }, []);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('darkMode', String(next));
  };

  // The two members (ids from the server's .env).
  const user1Id = '5780476905';
  const user2Id = '1362950195';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {/* Header */}
      <header className="border-b border-gray-200 dark:border-gray-800 sticky top-0 z-50 bg-white/95 dark:bg-gray-950/95 backdrop-blur-sm">
        <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Lizen</h1>
            <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
              Build habits together
            </p>
          </div>
          <SiteNav active="home">
            <button
              onClick={toggleDarkMode}
              className="p-2 rounded-lg bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 transition flex-shrink-0"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? '☀️' : '🌙'}
            </button>
          </SiteNav>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-6 sm:py-8 max-w-[1600px]">
        <div className="flex justify-center mb-6">
          <div className="inline-flex gap-1 bg-gray-100 dark:bg-gray-900 p-1 rounded-lg">
            {(['calendar', 'tasks'] as const).map((view) => (
              <button
                key={view}
                onClick={() => setSelectedView(view)}
                className={`px-5 py-2 rounded-md text-sm font-medium transition capitalize ${
                  selectedView === view
                    ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {view === 'calendar' ? 'This week & calendar' : 'Tasks'}
              </button>
            ))}
          </div>
        </div>
        {selectedView === 'calendar' ? (
          <div className="mx-auto max-w-6xl space-y-8">
            <TodayPanel />
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <UserStats userId={user1Id} />
              <UserStats userId={user2Id} />
            </div>
            <Calendar />
            <StreakOverview />
          </div>
        ) : (
          <div className="max-w-4xl mx-auto">
            <TaskList />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-200 dark:border-gray-800 mt-16 py-8">
        <div className="container mx-auto px-6 text-center">
          <p className="text-gray-600 dark:text-gray-400 text-sm font-medium">
            Made with ❤️ for Lily by Aj
          </p>
        </div>
      </footer>
    </div>
  );
}
