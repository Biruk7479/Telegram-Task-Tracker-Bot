'use client';

// Download / update page for the Lizen Android app. The APK is served from
// this site (public/app/), with public/app/latest.json describing the current
// version. The app reads the same file to know when an update is out, and
// links here with ?installed=<its version> so the page can say what changes.
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import SiteNav from '../../components/SiteNav';
import { downloadChecked } from '../../lib/apkDownload';

interface Release {
  version: string;
  notes: string;
  apkUrl: string;
  apkSize: number | null;
  sha256?: string;
  publishedAt: string;
}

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

// The download happens in the page and is checked before it is saved
// (lib/apkDownload.ts explains why). Both download buttons share this state.
type Download =
  | { step: 'idle' }
  | { step: 'loading'; percent: number }
  | { step: 'ready'; href: string; name: string }
  | { step: 'failed'; message: string };

function useCheckedDownload(latest: Release | null) {
  const [state, setState] = useState<Download>({ step: 'idle' });
  const busy = useRef(false);
  const start = async () => {
    if (!latest || busy.current) return;
    if (!latest.apkSize) {
      window.location.href = latest.apkUrl;
      return;
    }
    busy.current = true;
    setState({ step: 'loading', percent: 0 });
    let shown = 0;
    try {
      const blob = await downloadChecked(latest.apkUrl, latest.apkSize, latest.sha256, ({ received, total }) => {
        const percent = Math.floor((received / total) * 100);
        if (percent !== shown) {
          shown = percent;
          setState({ step: 'loading', percent });
        }
      });
      setState({ step: 'ready', href: URL.createObjectURL(blob), name: `Lizen-${latest.version}.apk` });
    } catch (err) {
      setState({ step: 'failed', message: err instanceof Error ? err.message : String(err) });
    } finally {
      busy.current = false;
    }
  };
  return { state, start };
}

function DownloadButton({ download, latest, label, className, icon }: {
  download: ReturnType<typeof useCheckedDownload>; latest: Release | null; label: string; className: string; icon?: ReactNode;
}) {
  const { state, start } = download;
  if (state.step === 'ready') {
    return (
      <a href={state.href} download={state.name} className={className}>
        Save &amp; install v{latest?.version}
      </a>
    );
  }
  if (state.step === 'loading') {
    return (
      <span className={`${className} relative overflow-hidden cursor-progress`} aria-live="polite">
        <span className="absolute inset-y-0 left-0 bg-white/25 transition-[width]" style={{ width: `${state.percent}%` }} />
        <span className="relative">{state.percent < 100 ? `Downloading… ${state.percent}%` : 'Checking the file…'}</span>
      </span>
    );
  }
  return (
    <button type="button" onClick={start} disabled={!latest} className={className}>
      {icon}
      {state.step === 'failed' ? 'Try again' : label}
    </button>
  );
}

// One line under the button saying what is happening.
function downloadNote(state: Download): string | null {
  if (state.step === 'loading') return 'Keep this page open. The file is checked when it arrives, so a damaged download can’t reach your phone.';
  if (state.step === 'ready') return 'Checked ✓ Tap “Save & install”, then open the file.';
  if (state.step === 'failed') return `${state.message} Try again, ideally on Wi-Fi.`;
  return null;
}

// **bold** and *italic* inside a line of release notes.
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold text-gray-900 dark:text-white">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

// Release notes are short Markdown: headings, bullets and plain lines.
function Notes({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return <p className="text-sm text-gray-500 dark:text-gray-400">No notes for this version.</p>;
  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        if (/^#{1,6}\s/.test(line)) {
          return <h4 key={i} className="pt-3 first:pt-0 text-sm font-semibold uppercase tracking-wider text-[var(--accent)]">{line.replace(/^#+\s*/, '')}</h4>;
        }
        if (/^[-*]\s/.test(line)) {
          return (
            <div key={i} className="flex gap-3 text-sm text-gray-700 dark:text-gray-300">
              <span className="mt-[0.45rem] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[var(--accent)]" />
              <span>{inline(line.replace(/^[-*]\s*/, ''))}</span>
            </div>
          );
        }
        return <p key={i} className="pt-2 text-sm text-gray-600 dark:text-gray-400">{inline(line)}</p>;
      })}
    </div>
  );
}

// ---------- the phone in the hero: a drawing of the home-screen widgets ----------

const Check = ({ done, color = '#3B6FE0' }: { done: boolean; color?: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" className="flex-shrink-0">
    {done ? (
      <>
        <circle cx="12" cy="12" r="11" fill={color} />
        <path d="M7.2 12.4l3.1 3.1 6.6-6.8" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </>
    ) : (
      <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(255,255,255,0.75)" strokeWidth="2" />
    )}
  </svg>
);

const Ring = ({ fraction, color, size = 64 }: { fraction: number; color: string; size?: number }) => {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${c * fraction} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  );
};

const glass = 'rounded-[1.4rem] bg-white/20 backdrop-blur-md border border-white/30 shadow-[0_8px_24px_rgba(0,0,0,0.18)]';

function PhoneMock() {
  const tasks: [string, string, boolean, boolean?][] = [
    ['Gym', '07:00', true],
    ['Study session', '17:00', true],
    ['IELTS practice', '19:00', false, true],
    ['Job applications · 1/2', '20:00', false],
    ['Bible — 1 chapter', '21:00', false],
  ];
  return (
    <div className="relative mx-auto w-[280px] sm:w-[300px]">
      <div className="absolute -inset-8 rounded-full bg-gradient-to-tr from-[#3B6FE0]/40 via-fuchsia-400/20 to-[#2F9E6A]/40 blur-3xl" aria-hidden />
      <div className="relative rounded-[2.8rem] bg-gray-900 p-3 shadow-2xl ring-1 ring-black/20">
        <div className="relative flex min-h-[580px] flex-col overflow-hidden rounded-[2.2rem] bg-gradient-to-br from-[#4c6fd8] via-[#8a63c9] to-[#e48fae]">
          <div className="absolute left-1/2 top-2 h-5 w-24 -translate-x-1/2 rounded-full bg-gray-900" aria-hidden />
          <div className="flex justify-between px-6 pt-2.5 text-[11px] font-semibold text-white/90">
            <span>9:41</span><span>●●● ▮</span>
          </div>

          <div className="space-y-3 px-4 pt-6">
            {/* Today widget */}
            <div className={`${glass} p-4 text-white`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[15px] font-semibold leading-tight">Today</p>
                  <p className="text-[11px] text-white/75">Mon, Dec 7 · 2/5</p>
                </div>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/25 text-lg leading-none">+</span>
              </div>
              <div className="mt-2 h-1 rounded-full bg-white/25"><div className="h-full w-2/5 rounded-full bg-white" /></div>
              <ul className="mt-2.5 space-y-2">
                {tasks.map(([name, time, done, late]) => (
                  <li key={name} className="flex items-center gap-2.5">
                    <Check done={done} color="#2F9E6A" />
                    <span className={`flex-1 truncate text-[13px] ${done ? 'text-white/60 line-through' : ''}`}>{name}</span>
                    <span className={`text-[11px] tabular-nums ${late ? 'font-semibold text-red-200' : 'text-white/70'}`}>{time}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Progress widget */}
              <div className={`${glass} flex flex-col items-center justify-center p-3 text-white`}>
                <div className="relative">
                  <Ring fraction={0.4} color="#ffffff" />
                  <span className="absolute inset-0 flex items-center justify-center text-sm font-bold">2/5</span>
                </div>
                <p className="mt-1.5 text-[11px] text-white/80">Week 85 pts</p>
              </div>
              {/* Next up widget */}
              <div className={`${glass} flex flex-col justify-between p-3 text-white`}>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/70">Next up</p>
                  <p className="mt-1 text-[13px] font-semibold leading-snug">IELTS practice</p>
                  <p className="text-[11px] text-red-200">19:00 · overdue</p>
                </div>
                <span className="mt-2 rounded-full bg-white py-1.5 text-center text-[12px] font-semibold text-[#3B6FE0]">✓ Done</span>
              </div>
            </div>

            {/* Together widget */}
            <div className={`${glass} p-3.5 text-white`}>
              {[['Aj', 68, '#7FA6FF'], ['Lily', 74, '#5FD39B']].map(([name, pct, color]) => (
                <div key={name as string} className="flex items-center gap-3 py-1">
                  <span className="w-9 text-[13px] font-semibold">{name}</span>
                  <div className="h-2 flex-1 rounded-full bg-white/25">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color as string }} />
                  </div>
                  <span className="w-9 text-right text-[12px] tabular-nums">{pct}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-auto flex justify-center gap-5 pb-5 pt-5" aria-hidden>
            {['bg-white/80', 'bg-white/60', 'bg-white/60', 'bg-white/60'].map((c, i) => (
              <span key={i} className={`h-11 w-11 rounded-2xl ${c}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- page ----------

const FEATURES = [
  {
    title: 'Tick from your home screen',
    body: 'Tap a task on the widget and it’s done, even with no signal. It syncs on its own as soon as it can.',
    icon: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  },
  {
    title: 'Nine widgets, your style',
    body: 'Today list, Next up, progress ring, the two of you side by side and more, in glass, solid or colour.',
    icon: <><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="17" height="7" rx="2" /></>,
  },
  {
    title: 'A score that goes up',
    body: 'Your week is the % of tasks you’ve finished. Every tick counts, and you can see how the other one is doing.',
    icon: <path d="M4 18l5-6 4 3 7-9" />,
  },
];

export default function DownloadPage() {
  const [latest, setLatest] = useState<Release | null>(null);
  const [failed, setFailed] = useState(false);
  const [installed, setInstalled] = useState<string | null>(null);

  useEffect(() => {
    setInstalled(new URLSearchParams(window.location.search).get('installed'));
    fetch('/app/latest.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((r) => setLatest({ version: r.version, notes: r.notes ?? '', apkUrl: r.apk, apkSize: r.size ?? null, sha256: r.sha256, publishedAt: r.publishedAt }))
      .catch(() => setFailed(true));
  }, []);

  const hasUpdate = useMemo(
    () => !!(latest && installed && isNewer(latest.version, installed)),
    [latest, installed],
  );
  const upToDate = !!(latest && installed && !hasUpdate);
  const directUrl = latest?.apkUrl ?? '#';
  const download = useCheckedDownload(latest);
  const note = downloadNote(download.state);

  return (
    <div className="min-h-screen">
      <header className="border-b border-gray-200 dark:border-gray-800 sticky top-0 z-50 bg-white/95 dark:bg-gray-950/95 backdrop-blur-sm">
        <div className="container mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <Link href="/" className="block">
            <h1 className="text-2xl font-light tracking-tight text-gray-900 dark:text-white">Lizen</h1>
            <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Build habits together</p>
          </Link>
          <SiteNav active="download" />
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 sm:py-12 max-w-5xl space-y-8">
        {/* Update notice, only when the app sent us here */}
        {installed && latest ? (
          <section
            id="update"
            className={`rounded-3xl border p-5 sm:p-6 shadow-lg flex flex-col sm:flex-row sm:items-center gap-4 ${hasUpdate
              ? 'bg-gradient-to-br from-emerald-50 to-emerald-100 dark:from-emerald-900/30 dark:to-emerald-800/20 border-emerald-300 dark:border-emerald-800'
              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800'}`}
          >
            <div className={`h-11 w-11 flex-shrink-0 rounded-full flex items-center justify-center text-lg font-bold ${hasUpdate ? 'bg-emerald-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-emerald-600'}`}>
              {hasUpdate ? '↑' : '✓'}
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                {hasUpdate ? `Update available: ${installed} → ${latest.version}` : `You're up to date (v${installed})`}
              </h2>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                {hasUpdate
                  ? note ?? 'Download it and open the file. It installs over the old version, and your login, widgets and settings stay.'
                  : 'Nothing to do. Lizen checks for new versions by itself and shows an Update button when one is out.'}
              </p>
            </div>
            {hasUpdate ? (
              <DownloadButton
                download={download} latest={latest} label={`Update to v${latest.version}`}
                className="inline-flex justify-center rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow hover:bg-emerald-700 transition"
              />
            ) : null}
          </section>
        ) : null}

        {/* Hero */}
        <section className="overflow-hidden rounded-[2rem] bg-white dark:bg-gray-900 shadow-xl border border-gray-200 dark:border-gray-800">
          <div className="grid lg:grid-cols-[1.1fr_1fr] items-center gap-10 p-6 sm:p-10 lg:p-12">
            <div>
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/lizen-icon.png" alt="" width={72} height={72} className="h-[72px] w-[72px] rounded-[1.3rem] shadow-lg" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent)]">Android app</p>
                  <h2 className="text-4xl sm:text-5xl font-semibold tracking-tight text-gray-900 dark:text-white">Lizen</h2>
                </div>
              </div>
              <p className="mt-6 text-xl sm:text-2xl leading-snug text-gray-800 dark:text-gray-100">
                Your shared to-do list, right on your home screen.
              </p>
              <p className="mt-3 text-gray-600 dark:text-gray-400">
                Tick tasks off straight from the widgets, see each other&apos;s day at a glance, and keep the weekly duel going.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <DownloadButton
                  download={download} latest={latest} label={latest ? `Download v${latest.version}` : 'Download the app'}
                  className="group inline-flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-[#3B6FE0] to-[#2F9E6A] px-7 py-4 text-lg font-semibold text-white shadow-lg shadow-blue-500/25 hover:shadow-xl hover:brightness-110 transition"
                  icon={<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="transition group-hover:translate-y-0.5"><path d="M12 3v12m0 0l-5-5m5 5l5-5M5 21h14" /></svg>}
                />
                {latest ? (
                  <a href="#whats-new" className="inline-flex items-center justify-center rounded-2xl border border-gray-300 dark:border-gray-700 px-6 py-4 text-base font-medium text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition">
                    What&apos;s new
                  </a>
                ) : null}
              </div>
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                {latest
                  ? `Version ${latest.version} · ${formatDate(latest.publishedAt)}${latest.apkSize ? ` · ${formatSize(latest.apkSize)}` : ''} · Android 7 or newer`
                  : failed ? 'Couldn’t load the version details. Refresh the page to try again.' : 'Loading the latest version…'}
              </p>
              {note ? <p className="mt-2 text-sm font-medium text-gray-700 dark:text-gray-300" aria-live="polite">{note}</p> : null}
              {download.state.step === 'failed' ? (
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Still stuck? <a href={directUrl} download className="underline">Download the file directly</a> instead.
                </p>
              ) : null}
              <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-600 dark:text-gray-400">
                {['Free', 'No Play Store needed', 'Updates show up in the app'].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2F9E6A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <PhoneMock />
          </div>
        </section>

        {/* Features */}
        <section className="grid sm:grid-cols-3 gap-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-3xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-6 shadow">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--accent)]" style={{ background: 'color-mix(in srgb, var(--accent) 12%, transparent)' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{f.icon}</svg>
              </div>
              <h3 className="mt-4 font-semibold text-gray-900 dark:text-white">{f.title}</h3>
              <p className="mt-1.5 text-sm text-gray-600 dark:text-gray-400">{f.body}</p>
            </div>
          ))}
        </section>

        {/* What's new */}
        {latest ? (
          <section id="whats-new" className="scroll-mt-28 rounded-3xl bg-white dark:bg-gray-900 shadow-lg border border-gray-200 dark:border-gray-800 p-6 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">What&apos;s new in {latest.version}</h3>
              <span className="text-sm text-gray-500 dark:text-gray-400">{formatDate(latest.publishedAt)}</span>
            </div>
            <div className="mt-5"><Notes text={latest.notes} /></div>
          </section>
        ) : null}

        {/* How to install */}
        <section className="rounded-3xl bg-white dark:bg-gray-900 shadow-lg border border-gray-200 dark:border-gray-800 p-6 sm:p-8">
          <h3 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">Install in a minute</h3>
          <ol className="mt-6 grid sm:grid-cols-3 gap-6">
            {[
              ['Download & open', 'Tap the download button on your phone, then open the file. If asked, allow your browser to install apps.'],
              ['Log in', 'Use your own password. The server address is already filled in.'],
              ['Add widgets', 'Long-press the home screen → Widgets → Lizen. Style them on the app’s Widgets tab.'],
            ].map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3B6FE0] to-[#2F9E6A] text-sm font-bold text-white">{i + 1}</span>
                <div>
                  <h4 className="font-semibold text-gray-900 dark:text-white">{title}</h4>
                  <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-6 divide-y divide-gray-200 dark:divide-gray-800 border-t border-gray-200 dark:border-gray-800">
            {[
              ['Android says “App not installed” or “There was a problem parsing the package”', 'The download was damaged on the way. Delete the file from Downloads and download it again, ideally on Wi-Fi. Don’t uninstall Lizen to fix this: updates install over the top and keep your login and widgets.'],
              ['“Not compatible with this phone” or “CPU not supported”', 'Lizen 1.2.6 and newer run on both 32-bit and 64-bit phones (including older ones like the Tecno Spark 7) and need Android 7 or newer. If you still see this, you have an older download: delete it and download again from this page.'],
              ['Android warns about unknown apps', 'That’s normal for apps from outside the Play Store. Allow it for your browser (or Files) once and install.'],
              ['How do I update later?', 'Lizen checks for new versions by itself and shows an Update button. It brings you back here with the new file.'],
            ].map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-gray-800 dark:text-gray-200">
                  {q}
                  <span className="ml-4 text-gray-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{a}</p>
              </details>
            ))}
          </div>
        </section>

      </main>

      <footer className="border-t border-gray-200 dark:border-gray-800 mt-12 py-8 text-center text-sm text-gray-600 dark:text-gray-400">
        Made with ❤️ for Lily by Aj
      </footer>
    </div>
  );
}
