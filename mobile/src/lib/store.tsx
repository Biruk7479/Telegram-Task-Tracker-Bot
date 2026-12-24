// App-wide state: who is logged in and the current board. The board refreshes
// every two minutes while the app is on screen (never in the background) and
// whenever it comes back to the foreground; marks are applied optimistically,
// then confirmed by the server.
import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { ApiError, fetchBoard, login as apiLogin } from './api';
import { applyLocally, replaceOccurrence } from './local';
import { forgetRemote } from './remote-cache';
import { applyOutbox, enqueue, flushOutbox, loadOutbox } from './outbox';
import { clearSession, loadSession, normalizeServerUrl, saveSession, type Session } from './storage';
import type { Action, Board, Member, Occurrence } from './types';
import { nativePendingTicks, newestCachedBoard } from '../widgets/native';
import { refreshWidgets } from '../widgets/refresh';
import { syncNotifications } from './notify';

interface Store {
  ready: boolean;
  session: Session | null;
  board: Board | null;
  error: string | null;
  refreshing: boolean;
  /** Ticks saved on the phone that the server has not confirmed yet. */
  syncing: number;
  /** Goes up each time the server's state arrives; screens reload their own data on it. */
  revision: number;
  me: Member | null;
  partner: Member | null;
  login: (serverUrl: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  act: (o: Occurrence, action: Action, amount?: number) => Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(0);
  const [revision, setRevision] = useState(0);
  // Callbacks read the session through a ref so they stay stable across renders.
  const sessionRef = useRef<Session | null>(null);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const handleError = useCallback(async (err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      await clearSession();
      forgetRemote();
      setSession(null);
      setBoard(null);
      setError('Your login expired. Please log in again.');
      refreshWidgets(null);
      return;
    }
    setError(err instanceof Error ? err.message : 'Something went wrong');
  }, []);

  // Sends any waiting ticks, then loads the board and draws the ticks that are
  // still waiting on top of it, so nothing you ticked ever flips back.
  const refresh = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    setRefreshing(true);
    try {
      const flushed = await flushOutbox(s);
      if (flushed.left && flushed.error) throw new ApiError(0, flushed.error);
      const fresh = await fetchBoard(s);
      // Ticks made on the native widgets are sent by the widgets themselves;
      // until the server has them they are drawn on top here as well.
      const outbox = [...await loadOutbox(), ...nativePendingTicks()];
      const shown = applyOutbox(fresh, s.user.telegramId, outbox);
      setSyncing(outbox.length);
      setBoard(shown);
      setRevision((n) => n + 1);
      setError(null);
      refreshWidgets(s, shown);
      syncNotifications(s, shown);
    } catch (err) {
      // No server: show the saved board with every waiting tick on it,
      // including ticks made on a widget since the app last drew.
      const outbox = [...await loadOutbox(), ...nativePendingTicks()];
      setSyncing(outbox.length);
      const cached = await newestCachedBoard();
      if (cached && !(err instanceof ApiError && err.status === 401)) {
        setBoard(applyOutbox(cached.board, s.user.telegramId, outbox));
      }
      await handleError(err);
    } finally {
      setRefreshing(false);
    }
  }, [handleError]);

  // Restore the session and the cached board, then refresh.
  useEffect(() => {
    (async () => {
      const [saved, cached, own] = await Promise.all([loadSession(), newestCachedBoard(), loadOutbox()]);
      const outbox = [...own, ...nativePendingTicks()];
      setSession(saved);
      if (saved && cached) setBoard(applyOutbox(cached.board, saved.user.telegramId, outbox));
      setSyncing(outbox.length);
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!session) return;
    const first = setTimeout(refresh, 0); // after this render, not inside it
    // Android can keep JS timers running while the app sits in the background;
    // the widgets and reminders look after themselves then.
    const timer = setInterval(() => { if (AppState.currentState === 'active') refresh(); }, 120_000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, [session, refresh]);

  const login = useCallback(async (serverUrl: string, password: string) => {
    const url = normalizeServerUrl(serverUrl);
    const { token, user } = await apiLogin(url, password);
    const next = { serverUrl: url, token, user };
    await saveSession(next);
    setError(null);
    setSession(next);
  }, []);

  const logout = useCallback(async () => {
    await clearSession();
    forgetRemote();
    setSession(null);
    setBoard(null);
    refreshWidgets(null);
  }, []);

  const act = useCallback(async (o: Occurrence, action: Action, amount = 1) => {
    const s = sessionRef.current;
    if (!s) return;
    const next = applyLocally(o, action, amount);
    // Finishing a task has its own feel; everything else is a plain tap.
    const felt = next.status === 'done' && o.status !== 'done'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.impactAsync(action === 'done' || action === 'progress' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
    felt.catch(() => {});
    setBoard((b) => (b ? replaceOccurrence(b, next) : b));
    // Saved first, so the tick survives a slow server or no signal; refresh sends it.
    await enqueue({ taskId: o.taskId, date: o.date, action, amount });
    setSyncing((n) => n + 1);
    await refresh();
  }, [refresh]);

  const value = useMemo<Store>(() => {
    const me = board?.members.find((m) => m.userId === session?.user.telegramId) ?? null;
    const partner = board?.members.find((m) => m.userId !== session?.user.telegramId) ?? null;
    return { ready, session, board, error, refreshing, syncing, revision, me, partner, login, logout, refresh, act };
  }, [ready, session, board, error, refreshing, syncing, revision, login, logout, refresh, act]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside StoreProvider');
  return store;
}
