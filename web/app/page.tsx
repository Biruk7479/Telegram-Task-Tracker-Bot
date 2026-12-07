'use client';

import { useState, useEffect } from 'react';
import Calendar from '../components/Calendar';
import UserStats from '../components/UserStats';
import UserStreaks from '../components/UserStreaks';
import TaskList from '../components/TaskList';
import SiteNav from '../components/SiteNav';
import TodayPanel from '../components/TodayPanel';
import { apiService } from '../lib/api';

export default function Home() {
  const [selectedView, setSelectedView] = useState<'calendar' | 'tasks'>('calendar');
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    // Check for saved dark mode preference
    const savedMode = localStorage.getItem('darkMode');
    if (savedMode) {
      setDarkMode(savedMode === 'true');
    }
  }, []);

  useEffect(() => {
    // Update document class and save preference
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('darkMode', 'true');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('darkMode', 'false');
    }
  }, [darkMode]);

  // The two members (ids from the server's .env); names come from the server
  // so every card agrees with the bot and the app.
  const user1Id = '5780476905';
  const user2Id = '1362950195';
  const [names, setNames] = useState<Record<string, string>>({ [user1Id]: 'Aj', [user2Id]: 'Lily' });
  useEffect(() => {
    apiService.getUsers()
      .then((users) => setNames((prev) => ({ ...prev, ...Object.fromEntries(users.map((u) => [u.telegramId, u.username])) })))
      .catch(() => {});
  }, []);
  const user1Name = names[user1Id];
  const user2Name = names[user2Id];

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
              onClick={() => setDarkMode(!darkMode)}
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
          <div className="flex flex-col xl:flex-row gap-6">
            {/* Left Column - Aj's Streaks */}
            <div className="w-full xl:w-72 flex-shrink-0 order-2 xl:order-1">
              <UserStreaks userId={user1Id} title={`${user1Name}'s Streaks`} />
            </div>

            {/* Middle Column - Main Content */}
            <div className="flex-1 order-1 xl:order-2 min-w-0">
              <TodayPanel />

              {/* Stats Row */}
              <div className="grid md:grid-cols-2 gap-6 mb-8">
                <UserStats userId={user1Id} showStreaks={false} />
                <UserStats userId={user2Id} showStreaks={false} />
              </div>

              {/* Calendar Row */}
              <div className="grid md:grid-cols-2 gap-6">
                <Calendar userId={user1Id} username={user1Name} />
                <Calendar userId={user2Id} username={user2Name} />
              </div>
            </div>

          
            <div className="w-full xl:w-72 flex-shrink-0 order-3">
              <UserStreaks userId={user2Id} title={`${user2Name}'s Streaks`} />
            </div>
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
