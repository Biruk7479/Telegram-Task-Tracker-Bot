'use client';

// Nothing of the site shows before someone logs in. This is only the screen:
// the data itself is protected by the server, which refuses requests without
// a login.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { isAxiosError } from 'axios';
import { apiService, auth } from '@/lib/api';

// A new phone has to be able to get the app before anyone can log in on it.
const OPEN_PAGES = ['/download'];

const reasonOf = (error: unknown) => {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === 401) return 'That password is not right. Try again.';
  if (status === 429) return 'Too many tries. Wait 15 minutes, then try again.';
  return 'Could not reach the server. Check your connection and try again.';
};

export default function LoginGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // null until the browser has been asked, so neither side flashes up.
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const check = () => setLoggedIn(!!auth.getToken());
    check();
    return auth.onChange(check);
  }, []);

  if (OPEN_PAGES.includes(path) || loggedIn) return <>{children}</>;
  return loggedIn === null ? null : <LoginForm />;
}

function LoginForm() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiService.login(password.trim()); // the gate opens by itself
    } catch (err) {
      setError(reasonOf(err));
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg shadow-sm p-8 w-full max-w-sm">
        <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Lizen</h1>
        <p className="mt-1 mb-6 text-sm text-gray-500 dark:text-gray-400">
          Log in with your own password. This device will remember you.
        </p>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            Password
            <input
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 w-full px-4 py-3 border border-gray-200 dark:border-gray-800 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-950 dark:text-white text-base font-normal"
            />
          </label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={busy || !password}
            className="w-full bg-blue-500 hover:bg-blue-600 disabled:opacity-60 text-white font-medium py-3 px-4 rounded-lg transition-colors text-sm"
          >
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>
        <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
          New phone? <Link href="/download" className="text-blue-600 dark:text-blue-400 hover:underline">Get the Lizen app</Link>
        </p>
      </div>
    </main>
  );
}
