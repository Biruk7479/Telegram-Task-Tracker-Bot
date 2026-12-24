'use client';

// The header navigation shared by every page. On a phone it scrolls sideways
// instead of running off the edge.
import Link from 'next/link';

type Key = 'home' | 'streaks' | 'plan' | 'rules' | 'dares' | 'manage' | 'download';

const LINKS: [Key, string, string][] = [
  ['home', '/', 'Dashboard'],
  ['streaks', '/streaks', 'Streaks'],
  ['plan', '/plan', 'Plan'],
  ['rules', '/rules', 'Rules'],
  ['dares', '/dares', 'Dares'],
  ['download', '/download', 'App'],
  ['manage', '/manage', 'Manage'],
];

export default function SiteNav({ active, children }: { active?: Key; children?: React.ReactNode }) {
  return (
    <nav className="flex items-center gap-2 min-w-0">
      {children}
      <div className="flex gap-1 bg-gray-100 dark:bg-gray-900 p-1 rounded-lg overflow-x-auto no-scrollbar min-w-0">
        {LINKS.map(([key, href, label]) => {
          const isActive = key === active;
          const primary = key === 'manage';
          return (
            <Link
              key={key}
              href={href}
              className={`whitespace-nowrap px-4 sm:px-5 py-2 rounded-md text-sm font-medium transition ${
                primary
                  ? 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm'
                  : isActive
                    ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
