'use client';

// Download / update page for the Lizen Android app. Versions are GitHub
// releases with the APK attached, so publishing a release is all it takes for
// the update to show up here (and in the app, which links to this page with
// ?installed=<its version> so the page can say exactly what changes).
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import SiteNav from '../../components/SiteNav';

const REPO = 'Biruk7479/Telegram-Task-Tracker-Bot';

interface Release {
  version: string;
  name: string;
  notes: string;
  url: string;
  apkUrl: string | null;
  apkSize: number | null;
  publishedAt: string;
}

const toRelease = (r: any): Release => {
  const apk = (r.assets ?? []).find((a: any) => String(a.name).endsWith('.apk'));
  return {
    version: String(r.tag_name ?? '').replace(/^v/, ''),
    name: r.name || r.tag_name,
    notes: r.body ?? '',
    url: r.html_url,
    apkUrl: apk?.browser_download_url ?? null,
    apkSize: apk?.size ?? null,
    publishedAt: r.published_at,
  };
};

const isNewer = (latest: string, current: string) => {
  const a = latest.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const formatSize = (bytes: number | null) => (bytes ? `${(bytes / 1024 / 1024).toFixed(0)} MB` : '');

// Release notes are short Markdown lists; render them without a library.
function Notes({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return <p className="text-sm text-gray-500 dark:text-gray-400">No notes for this version.</p>;
  return (
    <ul className="space-y-2">
      {lines.map((line, i) => {
        if (/^#{1,6}\s/.test(line)) {
          return <li key={i} className="pt-2 text-sm font-semibold text-gray-900 dark:text-white">{line.replace(/^#+\s*/, '')}</li>;
        }
        const body = line.replace(/^[-*]\s*/, '');
        return (
          <li key={i} className="flex gap-3 text-sm text-gray-700 dark:text-gray-300">
            <span className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--accent)]" />
            <span>{body.replace(/\*\*(.+?)\*\*/g, '$1')}</span>
          </li>
        );
      })}
    </ul>
  );
}

export default function DownloadPage() {
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [installed, setInstalled] = useState<string | null>(null);

  useEffect(() => {
    setInstalled(new URLSearchParams(window.location.search).get('installed'));
    fetch(`https://api.github.com/repos/${REPO}/releases?per_page=8`, { headers: { Accept: 'application/vnd.github+json' } })
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((list: any[]) => setReleases(list.filter((r) => !r.draft && !r.prerelease).map(toRelease)))
      .catch(() => setFailed(true));
  }, []);

  const latest = releases?.[0] ?? null;
  const hasUpdate = useMemo(
    () => !!(latest && installed && isNewer(latest.version, installed)),
    [latest, installed],
  );
  const upToDate = !!(latest && installed && !hasUpdate);
  const loaded = releases !== null || failed;
  const noRelease = releases !== null && releases.length === 0;
  const directUrl = latest?.apkUrl ?? `https://github.com/${REPO}/releases/latest`;

  return (
    <div className="min-h-screen">
      <header className="border-b border-gray-200 dark:border-gray-800 sticky top-0 z-50 bg-white/95 dark:bg-gray-950/95 backdrop-blur-sm">
        <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <Link href="/" className="block">
            <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Task Tracker</h1>
            <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Build habits together</p>
          </Link>
          <SiteNav active="download" />
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 sm:py-12 max-w-4xl space-y-6">
        {/* Hero */}
        <section className="bg-white dark:bg-gray-900 rounded-3xl shadow-lg border border-gray-200 dark:border-gray-800 p-6 sm:p-10">
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="h-20 w-20 flex-shrink-0 rounded-[1.4rem] bg-gradient-to-br from-[#3B6FE0] to-[#2F9E6A] shadow-lg flex items-center justify-center text-white text-3xl font-bold tracking-tight">
              LZ
            </div>
            <div className="flex-1">
              <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent)]">Android app</p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900 dark:text-white mt-1">Lizen</h2>
              <p className="text-gray-600 dark:text-gray-400 mt-2">
                Your shared tasks on your home screen. Tick things off straight from the widgets,
                see each other&apos;s day, and keep the weekly duel going.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <a
              href={directUrl}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-6 py-4 text-base font-semibold text-white shadow-md hover:opacity-90 transition"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0l-5-5m5 5l5-5M5 21h14" /></svg>
              {latest ? `Download v${latest.version}` : 'Download the app'}
            </a>
            {latest ? (
              <a href={latest.url} className="inline-flex items-center justify-center rounded-2xl border border-gray-300 dark:border-gray-700 px-6 py-4 text-base font-medium text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition">
                Release page
              </a>
            ) : null}
          </div>
          <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
            {latest
              ? `Version ${latest.version} · ${formatDate(latest.publishedAt)}${latest.apkSize ? ` · ${formatSize(latest.apkSize)}` : ''} · Android 8 or newer`
              : failed ? 'Could not load version details — the button opens the latest release on GitHub.'
                : noRelease ? 'The first release is on its way — check back soon.' : 'Loading the latest version…'}
          </p>
        </section>

        {/* Update */}
        <section
          id="update"
          className={`rounded-3xl border p-6 sm:p-8 shadow-lg ${hasUpdate
            ? 'bg-gradient-to-br from-emerald-50 to-emerald-100 dark:from-emerald-900/30 dark:to-emerald-800/20 border-emerald-300 dark:border-emerald-800'
            : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800'}`}
        >
          <div className="flex items-start gap-4">
            <div className={`mt-1 h-10 w-10 flex-shrink-0 rounded-full flex items-center justify-center text-lg ${hasUpdate ? 'bg-emerald-500 text-white' : 'bg-gray-100 dark:bg-gray-800'}`}>
              {hasUpdate ? '↑' : upToDate ? '✓' : '↻'}
            </div>
            <div className="flex-1">
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white">
                {hasUpdate ? `Update available: ${installed} → ${latest?.version}`
                  : upToDate ? `You're up to date (v${installed})`
                    : 'Update the app'}
              </h3>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                {upToDate
                  ? 'Nothing to do. Lizen checks for new versions on its own and shows an Update button on the Board when one is out.'
                  : 'Download the new APK and open it. Android installs it over the old version — your login, widgets and settings stay as they are.'}
              </p>
              {!upToDate && loaded && !noRelease ? (
                <a
                  href={directUrl}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow hover:bg-emerald-700 transition"
                >
                  {latest ? `Update to v${latest.version}` : 'Get the latest version'}
                </a>
              ) : null}
              <details className="mt-4 text-sm text-gray-600 dark:text-gray-400">
                <summary className="cursor-pointer font-medium text-gray-800 dark:text-gray-200">If Android says “App not installed”</summary>
                <p className="mt-2">
                  That happens once when moving from an older build that was signed differently. Uninstall Lizen, install the new
                  APK, and log in again with your password. Updates after that install in place.
                </p>
              </details>
            </div>
          </div>
        </section>

        {/* What's new */}
        {latest ? (
          <section className="bg-white dark:bg-gray-900 rounded-3xl shadow-lg border border-gray-200 dark:border-gray-800 p-6 sm:p-8">
            <h3 className="text-xl font-semibold text-gray-900 dark:text-white">What&apos;s new in {latest.version}</h3>
            <div className="mt-4"><Notes text={latest.notes} /></div>
          </section>
        ) : null}

        {/* How to */}
        <section className="grid sm:grid-cols-3 gap-4">
          {[
            ['1', 'Install', 'Open the downloaded file. If asked, allow your browser to install apps.'],
            ['2', 'Log in', 'Use your own password. The server address is filled in for you.'],
            ['3', 'Add widgets', 'Long-press the home screen → Widgets → Lizen. Style them on the app’s Widgets tab.'],
          ].map(([n, title, body]) => (
            <div key={n} className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 shadow">
              <div className="h-8 w-8 rounded-full bg-[var(--accent)] text-white text-sm font-bold flex items-center justify-center">{n}</div>
              <h4 className="mt-3 font-semibold text-gray-900 dark:text-white">{title}</h4>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{body}</p>
            </div>
          ))}
        </section>

        {/* Older versions */}
        {releases && releases.length > 1 ? (
          <section className="bg-white dark:bg-gray-900 rounded-3xl shadow-lg border border-gray-200 dark:border-gray-800 p-6 sm:p-8">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Earlier versions</h3>
            <ul className="mt-3 divide-y divide-gray-200 dark:divide-gray-800">
              {releases.slice(1).map((r) => (
                <li key={r.version} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <span className="text-gray-800 dark:text-gray-200 font-medium">v{r.version}</span>
                  <span className="text-gray-500 dark:text-gray-400 flex-1">{formatDate(r.publishedAt)}</span>
                  <a href={r.apkUrl ?? r.url} className="text-[var(--accent)] font-medium hover:underline">Download</a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </div>
  );
}
