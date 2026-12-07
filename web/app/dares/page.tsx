'use client';

// Dares: what the lower score has to do when a week settles. Anyone can read
// the list; logged in, either of you can add, edit and remove dares, and mark
// an owed dare as done. Removing and marking done ask first.
import { useCallback, useEffect, useState } from 'react';
import SiteNav from '../../components/SiteNav';
import { useConfirm } from '../../components/ConfirmDialog';
import { apiService, auth, AuthUser, Dare, OwedDare } from '../../lib/api';

const errorText = (err: unknown) =>
  (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Something went wrong — try again.';

export default function DaresPage() {
  const [darkMode, setDarkMode] = useState(false);
  const [dares, setDares] = useState<Dare[]>([]);
  const [owed, setOwed] = useState<OwedDare[]>([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [password, setPassword] = useState('');
  const [newText, setNewText] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
    if (auth.getToken()) setUser(auth.getUser());
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await apiService.getDares();
      setDares(data.dares);
      setOwed(data.owed);
    } catch {
      setMessage('The dares could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const login = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      try {
        setUser(await apiService.login(password));
        setPassword('');
      } catch {
        throw { response: { data: { error: 'That password is not right.' } } };
      }
    });
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    run(async () => {
      const dare = await apiService.addDare(newText);
      setDares((list) => [...list, dare]);
      setNewText('');
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const before = dares.find((d) => d._id === editing.id);
    if (!before || before.text === editing.text.trim()) {
      setEditing(null);
      return;
    }
    const ok = await confirm({
      title: 'Save this change?',
      body: (
        <>
          <p className="line-through opacity-70">{before.text}</p>
          <p className="mt-1 font-medium text-gray-900 dark:text-white">{editing.text.trim()}</p>
        </>
      ),
      confirmLabel: 'Save',
    });
    if (!ok) return;
    run(async () => {
      const dare = await apiService.updateDare(editing.id, editing.text);
      setDares((list) => list.map((d) => (d._id === dare._id ? dare : d)));
      setEditing(null);
    });
  };

  const remove = async (dare: Dare) => {
    const ok = await confirm({
      title: 'Remove this dare?',
      body: <>“{dare.text}” won’t be picked any more. Dares already owed stay owed.</>,
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    run(async () => {
      await apiService.deleteDare(dare._id);
      setDares((list) => list.filter((d) => d._id !== dare._id));
    });
  };

  const markDone = async (o: OwedDare) => {
    const ok = await confirm({
      title: `Did ${o.name} do it?`,
      body: <>“{o.dare}” will be crossed off {o.name}’s list.</>,
      confirmLabel: 'Yes, it’s done',
    });
    if (!ok) return;
    run(async () => setOwed(await apiService.completeOwedDare(o)));
  };

  const card = 'bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-800';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {dialog}
      <header className="border-b border-gray-200 dark:border-gray-800 sticky top-0 z-50 bg-white/95 dark:bg-gray-950/95 backdrop-blur-sm">
        <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Lizen</h1>
              <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Build habits together</p>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={toggleDarkMode}
                className="p-2 rounded-lg bg-gray-100 dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-800 transition"
                title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {darkMode ? '☀️' : '🌙'}
              </button>
              <SiteNav active="dares" />
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-3xl space-y-6">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">🎲 Dares</h2>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            When the week settles on Monday at 6:00 AM, whoever has the lower score gets one of these at random.
            Either of you can add, change or remove them.
          </p>
        </div>

        {message ? (
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-900/20 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">{message}</div>
        ) : null}

        {owed.length ? (
          <section className={`${card} p-6 border-rose-200 dark:border-rose-900`}>
            <h3 className="text-lg font-semibold text-rose-600 dark:text-rose-400">🚨 Still owed</h3>
            <ul className="mt-3 space-y-3">
              {owed.map((o) => (
                <li key={`${o.userId}-${o.index}`} className="flex items-start justify-between gap-3 rounded-xl bg-rose-50/70 dark:bg-rose-900/10 p-4">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-rose-500">{o.name} owes</div>
                    <div className="mt-1 text-gray-900 dark:text-white">{o.dare}</div>
                  </div>
                  {user ? (
                    <button
                      disabled={busy}
                      onClick={() => markDone(o)}
                      className="shrink-0 px-3 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition"
                    >
                      ✓ Done
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className={`${card} p-6`}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">The list</h3>
            <span className="text-sm text-gray-500 dark:text-gray-400">{dares.length} dare{dares.length === 1 ? '' : 's'}</span>
          </div>

          {loading ? (
            <div className="mt-4 space-y-2 animate-pulse">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800" />)}
            </div>
          ) : dares.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">The list is empty — add the first dare below.</p>
          ) : (
            <ol className="mt-4 divide-y divide-gray-100 dark:divide-gray-800">
              {dares.map((d, i) => (
                <li key={d._id} className="py-3 flex items-start gap-3">
                  <span className="mt-0.5 w-6 shrink-0 text-right text-sm tabular-nums text-gray-400">{i + 1}.</span>
                  {editing?.id === d._id ? (
                    <div className="flex-1 flex flex-col sm:flex-row gap-2">
                      <input
                        autoFocus
                        value={editing.text}
                        maxLength={200}
                        onChange={(e) => setEditing({ id: d._id, text: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null); }}
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button disabled={busy} onClick={saveEdit} className="px-3 py-2 rounded-lg text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">Save</button>
                        <button onClick={() => setEditing(null)} className="px-3 py-2 rounded-lg text-sm font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex-1 min-w-0">
                        <p className="text-gray-900 dark:text-white">{d.text}</p>
                        {d.addedByName ? <p className="text-xs text-gray-400 mt-0.5">added by {d.addedByName}</p> : null}
                      </div>
                      {user ? (
                        <div className="flex gap-1 shrink-0">
                          <button onClick={() => setEditing({ id: d._id, text: d.text })} className="px-2.5 py-1.5 rounded-lg text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800" title="Edit">✏️</button>
                          <button disabled={busy} onClick={() => remove(d)} className="px-2.5 py-1.5 rounded-lg text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20" title="Remove">🗑️</button>
                        </div>
                      ) : null}
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}

          {user ? (
            <form onSubmit={add} className="mt-4 flex flex-col sm:flex-row gap-2">
              <input
                value={newText}
                maxLength={200}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="A new dare, e.g. Cook the winner’s favourite meal"
                className="flex-1 px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <button disabled={busy || !newText.trim()} className="px-5 py-3 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition">
                ＋ Add dare
              </button>
            </form>
          ) : (
            <form onSubmit={login} className="mt-6 rounded-xl bg-gray-50 dark:bg-gray-950/60 border border-gray-100 dark:border-gray-800 p-4 flex flex-col sm:flex-row gap-2 sm:items-center">
              <span className="text-sm text-gray-600 dark:text-gray-400 sm:mr-2">Log in to add or change dares</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white text-sm"
              />
              <button disabled={busy || !password} className="px-4 py-2 rounded-lg text-sm font-semibold bg-gray-900 dark:bg-white text-white dark:text-gray-900 disabled:opacity-50">Log in</button>
            </form>
          )}
        </section>
      </main>

      <footer className="border-t border-gray-200 dark:border-gray-800 mt-16 py-8">
        <div className="container mx-auto px-6 text-center">
          <p className="text-gray-600 dark:text-gray-400 text-sm font-medium">Made with ❤️ for Lily by Aj</p>
        </div>
      </footer>
    </div>
  );
}
