// Thin client for the task tracker API. Every call takes the session so the
// same functions work in the app and in the widget's headless task.
import { cacheBoard, normalizeServerUrl, type Session } from './storage';
import type {
  Action, Board, Dare, Goal, HabitReport, HistoryReport, Occurrence, Owner, OwedDare, RangeReport, StructureArea, Task, User, WeekReport,
} from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Base = Pick<Session, 'serverUrl'> & Partial<Pick<Session, 'token'>>;

async function request<T>(base: Base, path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 15000);
  try {
    const res = await fetch(`${normalizeServerUrl(base.serverUrl)}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Client': 'app',
        ...(base.token ? { Authorization: `Bearer ${base.token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, controller.signal.aborted ? 'The server took too long to answer' : 'Could not reach the server');
  } finally {
    clearTimeout(timer);
  }
}

export const login = (serverUrl: string, password: string) =>
  request<{ token: string; user: User }>({ serverUrl }, '/api/auth/login', { method: 'POST', body: { password } });

export async function fetchBoard(session: Session, timeoutMs?: number) {
  const board = await request<Board>(session, '/api/board', { timeoutMs });
  await cacheBoard(board);
  return board;
}

export const mark = (session: Session, body: { taskId: string; date?: string; action: Action; amount?: number }, timeoutMs?: number) =>
  request<{ occurrence: Occurrence; previousStatus: string }>(session, '/api/occurrences/mark', { method: 'POST', body, timeoutMs });

export const fetchRange = (session: Session, from: string, to: string, timeoutMs?: number) =>
  request<RangeReport>(session, `/api/range?from=${from}&to=${to}`, { timeoutMs });

// Every task of every day in the range, for the calendar.
export const fetchHistory = (session: Session, from: string, to: string) =>
  request<HistoryReport>(session, `/api/history?from=${from}&to=${to}`);

// Every repeating task's whole history, for the streaks and graphs.
export const fetchHabits = (session: Session) => request<HabitReport>(session, '/api/habits');

export const fetchWeek = (session: Session, week?: string) =>
  request<WeekReport>(session, `/api/week${week ? `?week=${week}` : ''}`);

export const fetchTasks = (session: Session) => request<Task[]>(session, '/api/tasks');

export type TaskInput = Omit<Task, '_id'> & { startDate?: string };

export const createTask = (session: Session, task: Partial<TaskInput>) =>
  request<Task>(session, '/api/tasks', { method: 'POST', body: task });

export const updateTask = (session: Session, id: string, task: Partial<TaskInput>) =>
  request<Task>(session, `/api/tasks/${id}`, { method: 'PUT', body: task });

export const deleteTask = (session: Session, id: string) =>
  request<{ success: boolean }>(session, `/api/tasks/${id}`, { method: 'DELETE' });

// ---------- dares ----------
// What the week's lower score has to do; either of you can edit the list.
export const fetchDares = (session: Session) => request<{ dares: Dare[]; owed: OwedDare[] }>(session, '/api/dares');

export const addDare = (session: Session, text: string) =>
  request<Dare>(session, '/api/dares', { method: 'POST', body: { text } });

export const updateDare = (session: Session, id: string, text: string) =>
  request<Dare>(session, `/api/dares/${id}`, { method: 'PUT', body: { text } });

export const deleteDare = (session: Session, id: string) =>
  request<{ success: boolean }>(session, `/api/dares/${id}`, { method: 'DELETE' });

export const completeOwedDare = (session: Session, owed: OwedDare) =>
  request<{ owed: OwedDare[] }>(session, '/api/dares/owed/done', { method: 'POST', body: { userId: owed.userId, index: owed.index, dare: owed.dare } });

export const fetchStructure = (session: Session) => request<StructureArea[]>(session, '/api/structure');

// Adds a category for that owner; an existing name (any case) comes back as is.
export const addCategory = (session: Session, owner: Owner, area: string) =>
  request<StructureArea>(session, '/api/structure/areas', { method: 'POST', body: { owner, area } });

export const contribute = (session: Session, goalId: string, amount: number, note = '') =>
  request<Goal>(session, `/api/goals/${goalId}/contribute`, { method: 'POST', body: { amount, note } });

// ---------- app updates ----------
// The app is downloaded from the website, which keeps a small version file
// (/app/latest.json) next to the APK. The update check reads that file.
export const SITE = 'https://aj-and-lis-task-tracker.vercel.app';
export const DOWNLOAD_PAGE = `${SITE}/download`;

export interface Release {
  version: string;
  notes: string;
  url: string;
  apkUrl: string | null;
  publishedAt: string;
}

export async function fetchLatestRelease(timeoutMs = 10000): Promise<Release | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${SITE}/app/latest.json`, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return null;
    const r = await res.json();
    if (!r?.version) return null;
    return {
      version: String(r.version),
      notes: r.notes ?? '',
      url: DOWNLOAD_PAGE,
      apkUrl: r.apk ? new URL(r.apk, SITE).toString() : null,
      publishedAt: r.publishedAt ?? '',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// "1.10.0" > "1.9.2"
export const isNewer = (latest: string, current: string) => {
  const a = latest.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
};

// What a single tap on one of your own items does: a counter goes up by one,
// a finished item is undone, anything else is marked done.
export const tapAction = (o: Occurrence): Action => {
  if (o.status === 'done') return 'undo';
  if (o.target > 1) return 'progress';
  return 'done';
};
